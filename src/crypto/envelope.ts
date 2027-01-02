import { decodeUtf8, enc, pack, random, unpack } from "./legacy";
import { native } from "../platform";
import { readUserPrefs } from "../shell/storage";

export class PassphraseRequiredError extends Error {
  readonly code = "PASSPHRASE_REQUIRED";
  constructor(message = "Enter your sync passphrase to unlock this match on this device.") {
    super(message);
    this.name = "PassphraseRequiredError";
  }
}

export type EnvelopeMeta = {
  v: 2 | 3;
  gameId: string;
  game: string;
  turn: number;
  prevHash: string;
  pubSign: JsonWebKey;
  pubDh: JsonWebKey;
};

export type EnvelopePayload = {
  meta: EnvelopeMeta;
  pub: string;
  vaultA: string;
  vaultB: string;
  sig: string;
};

export type LocalSession = {
  gameId: string;
  game: string;
  seat: 0 | 1;
  vaultKey: string;
  signPriv: JsonWebKey;
  signPub: JsonWebKey;
  dhPriv: JsonWebKey;
  dhPub: JsonWebKey;
  peerSignPub?: JsonWebKey;
  peerDhPub?: JsonWebKey;
  lastTurn: number;
  lastHash: string;
  lastVaultA: string;
  lastVaultB: string;
  lastRecoveryA?: string;
  lastRecoveryB?: string;
};

export type OpenedEnvelope<Pub = unknown, Priv = unknown> = {
  gameId: string;
  game: string;
  turn: number;
  seat: 0 | 1;
  isJoin: boolean;
  publicState: Pub;
  privateState: Priv | null;
};

const PREFIX = "ogs:env:v2:";
const PUB_AAD = enc.encode("ogs/e2/pub");
const VAULT_AAD = enc.encode("ogs/e2/vault");
const REC_AAD = enc.encode("ogs/e3/rec");
const HKDF_INFO = enc.encode("ogs/e2/session");
const BACKUP_PREFIX = "ogsk1.";

const GAME_CODES = [
  "dice",
  "race",
  "triplet",
  "pebbles",
  "edges",
  "duel",
  "salvo",
  "connect4",
  "chess",
  "cornerstone",
] as const;

const FLAG_VAULT_A = 1 << 0;
const FLAG_VAULT_B = 1 << 1;
const FLAG_REC_A = 1 << 2;
const FLAG_REC_B = 1 << 3;
const FLAG_PREV_HASH = 1 << 4;

function slot(gameId: string): string {
  return PREFIX + gameId;
}

function canonical(body: {
  meta: EnvelopeMeta;
  pub: string;
  vaultA: string;
  vaultB: string;
}): string {
  return JSON.stringify([
    body.meta.v,
    body.meta.gameId,
    body.meta.game,
    body.meta.turn,
    body.meta.prevHash,
    body.meta.pubSign,
    body.meta.pubDh,
    body.pub,
    body.vaultA,
    body.vaultB,
  ]);
}

async function sha256Bytes(text: string): Promise<Uint8Array<ArrayBuffer>> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(text));
  return new Uint8Array(digest);
}

async function sha256(text: string): Promise<string> {
  return pack(await sha256Bytes(text));
}

async function sha256Short(text: string): Promise<string> {
  return pack((await sha256Bytes(text)).slice(0, 16));
}

async function importAes(rawKey: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

async function aesEncryptBytes(
  key: CryptoKey,
  plaintext: Uint8Array<ArrayBuffer>,
  aad: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const iv = random(12);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad },
    key,
    plaintext,
  );
  const combined = new Uint8Array(iv.length + ct.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(ct), iv.length);
  return combined;
}

async function aesDecryptBytes(
  key: CryptoKey,
  bytes: Uint8Array<ArrayBuffer>,
  aad: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  if (bytes.length < 28) throw Error("Ciphertext too short");
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes.slice(0, 12), additionalData: aad },
    key,
    bytes.slice(12),
  );
  return new Uint8Array(pt);
}

async function aesEncrypt(
  key: CryptoKey,
  plaintext: string,
  aad: Uint8Array<ArrayBuffer>,
): Promise<string> {
  return pack(await aesEncryptBytes(key, enc.encode(plaintext), aad));
}

async function aesDecrypt(
  key: CryptoKey,
  encoded: string,
  aad: Uint8Array<ArrayBuffer>,
): Promise<string> {
  return decodeUtf8(await aesDecryptBytes(key, unpack(encoded), aad));
}

function pad32(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(32);
  if (bytes.length >= 32) {
    out.set(bytes.slice(bytes.length - 32), 0);
  } else {
    out.set(bytes, 32 - bytes.length);
  }
  return out;
}

function jwkToRawPub(jwk: JsonWebKey): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(64);
  out.set(pad32(unpack(jwk.x || "")), 0);
  out.set(pad32(unpack(jwk.y || "")), 32);
  return out;
}

function rawPubToJwk(bytes: Uint8Array): JsonWebKey {
  return {
    kty: "EC",
    crv: "P-256",
    x: pack(bytes.slice(0, 32)),
    y: pack(bytes.slice(32, 64)),
  };
}

function jwkToRawPriv(jwk: JsonWebKey): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(96);
  out.set(pad32(unpack(jwk.x || "")), 0);
  out.set(pad32(unpack(jwk.y || "")), 32);
  out.set(pad32(unpack(jwk.d || "")), 64);
  return out;
}

function rawPrivToJwk(bytes: Uint8Array): { pub: JsonWebKey; priv: JsonWebKey } {
  const x = pack(bytes.slice(0, 32));
  const y = pack(bytes.slice(32, 64));
  const d = pack(bytes.slice(64, 96));
  return {
    pub: { kty: "EC", crv: "P-256", x, y },
    priv: { kty: "EC", crv: "P-256", x, y, d },
  };
}

async function deriveRecoveryKey(
  passphrase: string,
  gameId: string,
): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    "raw",
    enc.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: enc.encode("ogs/e3/rec/" + gameId),
      iterations: 100000,
      hash: "SHA-256",
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function buildRecoveryBlob(
  session: Pick<LocalSession, "gameId" | "signPriv" | "dhPriv" | "vaultKey">,
  passphrase: string,
): Promise<string> {
  const raw = new Uint8Array(224);
  raw.set(jwkToRawPriv(session.signPriv), 0);
  raw.set(jwkToRawPriv(session.dhPriv), 96);
  raw.set(pad32(unpack(session.vaultKey)), 192);
  const key = await deriveRecoveryKey(passphrase, session.gameId);
  return pack(await aesEncryptBytes(key, raw, REC_AAD));
}

async function restoreFromRecoveryBlob(
  recBlob: string,
  gameId: string,
  passphrase: string,
): Promise<{
  signPub: JsonWebKey;
  signPriv: JsonWebKey;
  dhPub: JsonWebKey;
  dhPriv: JsonWebKey;
  vaultKey: string;
}> {
  const key = await deriveRecoveryKey(passphrase, gameId);
  let raw: Uint8Array<ArrayBuffer>;
  try {
    raw = await aesDecryptBytes(key, unpack(recBlob), REC_AAD);
  } catch {
    throw new PassphraseRequiredError("Incorrect sync passphrase.");
  }
  if (raw.length !== 224) {
    throw new PassphraseRequiredError("Corrupted recovery blob.");
  }
  const sign = rawPrivToJwk(raw.slice(0, 96));
  const dh = rawPrivToJwk(raw.slice(96, 192));
  const vaultKey = pack(raw.slice(192, 224));
  return {
    signPub: sign.pub,
    signPriv: sign.priv,
    dhPub: dh.pub,
    dhPriv: dh.priv,
    vaultKey,
  };
}

function getEffectivePassphrase(override?: string): string {
  if (override !== undefined) return override.trim();
  try {
    return readUserPrefs().syncPassphrase?.trim() ?? "";
  } catch {
    return "";
  }
}

function isEmptyPrivate(priv: unknown): boolean {
  if (priv === null || priv === undefined) return true;
  if (typeof priv === "object" && !Array.isArray(priv)) {
    return Object.keys(priv).length === 0;
  }
  return false;
}

async function generateSigningPair() {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  return {
    priv: await crypto.subtle.exportKey("jwk", pair.privateKey),
    pub: await crypto.subtle.exportKey("jwk", pair.publicKey),
  };
}

async function generateDhPair() {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  return {
    priv: await crypto.subtle.exportKey("jwk", pair.privateKey),
    pub: await crypto.subtle.exportKey("jwk", pair.publicKey),
  };
}

function cleanJwk(jwk: JsonWebKey): JsonWebKey {
  const out: JsonWebKey = { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y };
  if (jwk.d) out.d = jwk.d;
  return out;
}

async function deriveSessionKey(
  myDhPriv: JsonWebKey,
  peerDhPub: JsonWebKey,
  gameId: string,
): Promise<CryptoKey> {
  const priv = await crypto.subtle.importKey(
    "jwk",
    cleanJwk(myDhPriv),
    { name: "ECDH", namedCurve: "P-256" },
    false,
    ["deriveBits"],
  );
  const pub = await crypto.subtle.importKey(
    "jwk",
    cleanJwk(peerDhPub),
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "ECDH", public: pub },
    priv,
    256,
  );
  const hkdfKey = await crypto.subtle.importKey("raw", bits, "HKDF", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: enc.encode("ogs/e2/" + gameId),
      info: HKDF_INFO,
    },
    hkdfKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function signBytes(
  privJwk: JsonWebKey,
  data: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey(
    "jwk",
    cleanJwk(privJwk),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    data,
  );
  return new Uint8Array(sig);
}

async function verifyBytes(
  pubJwk: JsonWebKey,
  data: Uint8Array<ArrayBuffer>,
  sig: Uint8Array<ArrayBuffer>,
): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    "jwk",
    cleanJwk(pubJwk),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  return crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    sig,
    data,
  );
}

async function verifyBody(env: EnvelopePayload): Promise<boolean> {
  return verifyBytes(
    env.meta.pubSign,
    enc.encode(canonical(env)),
    unpack(env.sig),
  );
}

function loadSession(gameId: string): LocalSession | null {
  try {
    const raw = localStorage.getItem(slot(gameId));
    return raw ? (JSON.parse(raw) as LocalSession) : null;
  } catch {
    return null;
  }
}

function saveSession(session: LocalSession) {
  localStorage.setItem(slot(session.gameId), JSON.stringify(session));
}

function writeLenChunk(chunks: Uint8Array[], bytes: Uint8Array) {
  if (bytes.length > 65535) throw Error("Envelope field too large");
  const len = new Uint8Array(2);
  len[0] = (bytes.length >> 8) & 0xff;
  len[1] = bytes.length & 0xff;
  chunks.push(len, bytes);
}

function concatBytes(chunks: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

type DecodedV3 = {
  meta: EnvelopeMeta;
  pubBytes: Uint8Array<ArrayBuffer>;
  vaultA: Uint8Array<ArrayBuffer> | null;
  vaultB: Uint8Array<ArrayBuffer> | null;
  recoveryA: string;
  recoveryB: string;
  bodyBytes: Uint8Array<ArrayBuffer>;
  sigBytes: Uint8Array<ArrayBuffer>;
};

async function encodeV3(args: {
  gameId: string;
  game: string;
  turn: number;
  prevHashBytes: Uint8Array | null;
  pubSign: JsonWebKey;
  pubDh: JsonWebKey;
  pubBytes: Uint8Array;
  vaultA: Uint8Array | null;
  vaultB: Uint8Array | null;
  recoveryA?: string;
  recoveryB?: string;
  signPriv: JsonWebKey;
}): Promise<string> {
  const idBytes = unpack(args.gameId);
  if (idBytes.length !== 6) throw Error("Invalid gameId length");

  let flags = 0;
  if (args.vaultA?.length) flags |= FLAG_VAULT_A;
  if (args.vaultB?.length) flags |= FLAG_VAULT_B;
  if (args.recoveryA) flags |= FLAG_REC_A;
  if (args.recoveryB) flags |= FLAG_REC_B;
  if (args.prevHashBytes?.length) flags |= FLAG_PREV_HASH;

  const chunks: Uint8Array[] = [new Uint8Array([flags]), idBytes];

  const gameIdx = GAME_CODES.indexOf(args.game as (typeof GAME_CODES)[number]);
  if (gameIdx >= 0) {
    chunks.push(new Uint8Array([gameIdx]));
  } else {
    const gBytes = enc.encode(args.game);
    if (gBytes.length > 255) throw Error("Game name too long");
    chunks.push(new Uint8Array([255, gBytes.length]), gBytes);
  }

  chunks.push(
    new Uint8Array([(args.turn >> 8) & 0xff, args.turn & 0xff]),
    jwkToRawPub(args.pubSign),
    jwkToRawPub(args.pubDh),
  );

  if (flags & FLAG_PREV_HASH) {
    const h = args.prevHashBytes!;
    if (h.length < 16) throw Error("Invalid prevHash length");
    chunks.push(h.slice(0, 16));
  }

  writeLenChunk(chunks, args.pubBytes);
  if (flags & FLAG_VAULT_A) writeLenChunk(chunks, args.vaultA!);
  if (flags & FLAG_VAULT_B) writeLenChunk(chunks, args.vaultB!);
  if (flags & FLAG_REC_A) writeLenChunk(chunks, unpack(args.recoveryA!));
  if (flags & FLAG_REC_B) writeLenChunk(chunks, unpack(args.recoveryB!));

  const bodyBytes = concatBytes(chunks);
  const sigBytes = await signBytes(args.signPriv, bodyBytes);
  return "e3_" + pack(concatBytes([bodyBytes, sigBytes]));
}

function decodeV3(fragment: string): DecodedV3 {
  if (!fragment.startsWith("e3_")) throw Error("Not an e3 envelope");
  const all = unpack(fragment.slice(3));
  if (all.length < 1 + 6 + 1 + 2 + 64 + 64 + 2 + 64) {
    throw Error("Malformed e3 envelope");
  }
  const bodyLen = all.length - 64;
  const bodyBytes = all.slice(0, bodyLen);
  const sigBytes = all.slice(bodyLen);

  let off = 0;
  const readBytes = (n: number) => {
    if (off + n > bodyLen) throw Error("Truncated e3 envelope");
    const slice = bodyBytes.slice(off, off + n);
    off += n;
    return slice;
  };
  const readLenChunk = () => {
    const lenBuf = readBytes(2);
    const len = (lenBuf[0] << 8) | lenBuf[1];
    return readBytes(len);
  };

  const flags = readBytes(1)[0];
  const gameId = pack(readBytes(6));
  const code = readBytes(1)[0];
  let game: string;
  if (code < GAME_CODES.length) {
    game = GAME_CODES[code];
  } else if (code === 255) {
    const gLen = readBytes(1)[0];
    game = decodeUtf8(readBytes(gLen));
  } else {
    throw Error("Unknown game code in e3 envelope");
  }
  const turnBuf = readBytes(2);
  const turn = (turnBuf[0] << 8) | turnBuf[1];
  const pubSign = rawPubToJwk(readBytes(64));
  const pubDh = rawPubToJwk(readBytes(64));
  const prevHash = flags & FLAG_PREV_HASH ? pack(readBytes(16)) : "";
  const pubBytes = readLenChunk();
  const vaultA = flags & FLAG_VAULT_A ? readLenChunk() : null;
  const vaultB = flags & FLAG_VAULT_B ? readLenChunk() : null;
  const recoveryA = flags & FLAG_REC_A ? pack(readLenChunk()) : "";
  const recoveryB = flags & FLAG_REC_B ? pack(readLenChunk()) : "";

  if (off !== bodyLen) throw Error("Trailing bytes in e3 envelope");

  return {
    meta: { v: 3, gameId, game, turn, prevHash, pubSign, pubDh },
    pubBytes,
    vaultA,
    vaultB,
    recoveryA,
    recoveryB,
    bodyBytes,
    sigBytes,
  };
}

function decodeEnvelopeV2(fragment: string): EnvelopePayload {
  if (!fragment.startsWith("e2.")) throw Error("Not an e2 envelope");
  const json = decodeUtf8(unpack(fragment.slice(3)));
  const env = JSON.parse(json) as EnvelopePayload;
  if (
    !env ||
    env.meta?.v !== 2 ||
    typeof env.meta.gameId !== "string" ||
    !/^[A-Za-z0-9_-]{8,24}$/.test(env.meta.gameId) ||
    typeof env.meta.game !== "string" ||
    !Number.isInteger(env.meta.turn) ||
    env.meta.turn < 0 ||
    typeof env.meta.prevHash !== "string" ||
    typeof env.pub !== "string" ||
    typeof env.vaultA !== "string" ||
    typeof env.vaultB !== "string" ||
    typeof env.sig !== "string"
  ) {
    throw Error("Malformed envelope");
  }
  return env;
}

function sameJwk(a: JsonWebKey, b: JsonWebKey): boolean {
  return a.kty === b.kty && a.crv === b.crv && a.x === b.x && a.y === b.y;
}

export function peekEnvelopeMeta(fragment: string): {
  gameId: string;
  game: string;
  turn: number;
} {
  if (fragment.startsWith("e3_")) {
    const { meta } = decodeV3(fragment);
    return { gameId: meta.gameId, game: meta.game, turn: meta.turn };
  }
  const env = decodeEnvelopeV2(fragment);
  return {
    gameId: env.meta.gameId,
    game: env.meta.game,
    turn: env.meta.turn,
  };
}

export async function createMatch<Pub, Priv>(
  game: string,
  initialPublic: Pub,
  privateStateA: Priv,
  passphraseOverride?: string,
): Promise<{ fragment: string; gameId: string }> {
  const gameId = pack(random(6));
  const vaultKeyBytes = random(32);
  const vaultKey = await importAes(vaultKeyBytes);
  const sign = await generateSigningPair();
  const dh = await generateDhPair();

  const vaultABytes = isEmptyPrivate(privateStateA)
    ? null
    : await aesEncryptBytes(
        vaultKey,
        enc.encode(JSON.stringify(privateStateA)),
        VAULT_AAD,
      );
  const vaultA = vaultABytes ? pack(vaultABytes) : "";

  const passphrase = getEffectivePassphrase(passphraseOverride);
  const recoveryA = passphrase
    ? await buildRecoveryBlob(
        {
          gameId,
          signPriv: sign.priv,
          dhPriv: dh.priv,
          vaultKey: pack(vaultKeyBytes),
        },
        passphrase,
      )
    : undefined;

  const fragment = await encodeV3({
    gameId,
    game,
    turn: 0,
    prevHashBytes: null,
    pubSign: sign.pub,
    pubDh: dh.pub,
    pubBytes: enc.encode(JSON.stringify(initialPublic)),
    vaultA: vaultABytes,
    vaultB: null,
    recoveryA,
    signPriv: sign.priv,
  });
  const lastHash = await sha256Short(fragment);

  saveSession({
    gameId,
    game,
    seat: 0,
    vaultKey: pack(vaultKeyBytes),
    signPriv: sign.priv,
    signPub: sign.pub,
    dhPriv: dh.priv,
    dhPub: dh.pub,
    lastTurn: 0,
    lastHash,
    lastVaultA: vaultA,
    lastVaultB: "",
    ...(recoveryA ? { lastRecoveryA: recoveryA } : {}),
  });

  return { fragment, gameId };
}

export async function openEnvelope<Pub = unknown, Priv = unknown>(
  fragment: string,
  passphraseOverride?: string,
): Promise<OpenedEnvelope<Pub, Priv>> {
  if (fragment.startsWith("e3_")) {
    const env = decodeV3(fragment);
    const valid = await verifyBytes(
      env.meta.pubSign,
      env.bodyBytes,
      env.sigBytes,
    );
    if (!valid) throw Error("Invalid envelope signature");

    const { meta } = env;
    let existing = loadSession(meta.gameId);
    const incomingHash = await sha256Short(fragment);

    // Joining Player B on Turn 0
    if (!existing && meta.turn === 0) {
      const vaultKeyBytes = random(32);
      const sign = await generateSigningPair();
      const dh = await generateDhPair();
      const session: LocalSession = {
        gameId: meta.gameId,
        game: meta.game,
        seat: 1,
        vaultKey: pack(vaultKeyBytes),
        signPriv: sign.priv,
        signPub: sign.pub,
        dhPriv: dh.priv,
        dhPub: dh.pub,
        peerSignPub: meta.pubSign,
        peerDhPub: meta.pubDh,
        lastTurn: 0,
        lastHash: incomingHash,
        lastVaultA: env.vaultA ? pack(env.vaultA) : "",
        lastVaultB: "",
        ...(env.recoveryA ? { lastRecoveryA: env.recoveryA } : {}),
      };
      saveSession(session);
      return {
        gameId: meta.gameId,
        game: meta.game,
        turn: 0,
        seat: 1,
        isJoin: true,
        publicState: JSON.parse(decodeUtf8(env.pubBytes)) as Pub,
        privateState: null,
      };
    }

    // Cross-device passphrase recovery for Turn >= 1
    if (!existing && meta.turn > 0) {
      const recipientSeat: 0 | 1 = meta.turn % 2 === 0 ? 1 : 0;
      const recBlob = recipientSeat === 0 ? env.recoveryA : env.recoveryB;
      if (!recBlob) {
        throw Error(
          "Missing local match keys. Open this link in the browser where you started or import your match backup.",
        );
      }
      const pass = getEffectivePassphrase(passphraseOverride);
      if (!pass) {
        throw new PassphraseRequiredError();
      }
      const restored = await restoreFromRecoveryBlob(recBlob, meta.gameId, pass);
      existing = {
        gameId: meta.gameId,
        game: meta.game,
        seat: recipientSeat,
        vaultKey: restored.vaultKey,
        signPriv: restored.signPriv,
        signPub: restored.signPub,
        dhPriv: restored.dhPriv,
        dhPub: restored.dhPub,
        peerSignPub: meta.pubSign,
        peerDhPub: meta.pubDh,
        lastTurn: meta.turn - 1,
        lastHash: meta.prevHash,
        lastVaultA: env.vaultA ? pack(env.vaultA) : "",
        lastVaultB: env.vaultB ? pack(env.vaultB) : "",
        ...(env.recoveryA ? { lastRecoveryA: env.recoveryA } : {}),
        ...(env.recoveryB ? { lastRecoveryB: env.recoveryB } : {}),
      };
    }

    const session = existing!;
    // Anti-replay / anti-fork check
    if (meta.turn <= session.lastTurn) {
      throw Error("Stale or replayed turn link.");
    }
    if (meta.prevHash !== session.lastHash) {
      throw Error("Turn history mismatch (forked link detected).");
    }
    // Pin opponent signing key on first reply
    if (session.peerSignPub) {
      if (!sameJwk(session.peerSignPub, meta.pubSign)) {
        throw Error("Unexpected sender signature key.");
      }
    } else {
      session.peerSignPub = meta.pubSign;
      session.peerDhPub = meta.pubDh;
    }

    const sessionKey = await deriveSessionKey(
      session.dhPriv,
      session.peerDhPub!,
      session.gameId,
    );
    const publicState = JSON.parse(
      decodeUtf8(await aesDecryptBytes(sessionKey, env.pubBytes, PUB_AAD)),
    ) as Pub;

    const myVaultBytes = session.seat === 0 ? env.vaultA : env.vaultB;
    let privateState: Priv | null = null;
    if (myVaultBytes) {
      const vaultKey = await importAes(unpack(session.vaultKey));
      privateState = JSON.parse(
        decodeUtf8(await aesDecryptBytes(vaultKey, myVaultBytes, VAULT_AAD)),
      ) as Priv;
    }

    session.lastTurn = meta.turn;
    session.lastHash = incomingHash;
    session.lastVaultA = env.vaultA ? pack(env.vaultA) : "";
    session.lastVaultB = env.vaultB ? pack(env.vaultB) : "";
    if (env.recoveryA) session.lastRecoveryA = env.recoveryA;
    if (env.recoveryB) session.lastRecoveryB = env.recoveryB;
    saveSession(session);

    return {
      gameId: meta.gameId,
      game: meta.game,
      turn: meta.turn,
      seat: session.seat,
      isJoin: false,
      publicState,
      privateState,
    };
  }

  // Legacy v2 envelope support
  const env = decodeEnvelopeV2(fragment);
  const valid = await verifyBody(env);
  if (!valid) throw Error("Invalid envelope signature");

  const { meta } = env;
  const existing = loadSession(meta.gameId);
  const incomingHash = await sha256(fragment);

  if (!existing) {
    if (meta.turn !== 0) {
      throw Error(
        "Missing local match keys. Open this link in the browser where you started or import your match backup.",
      );
    }
    const vaultKeyBytes = random(32);
    const sign = await generateSigningPair();
    const dh = await generateDhPair();
    const session: LocalSession = {
      gameId: meta.gameId,
      game: meta.game,
      seat: 1,
      vaultKey: pack(vaultKeyBytes),
      signPriv: sign.priv,
      signPub: sign.pub,
      dhPriv: dh.priv,
      dhPub: dh.pub,
      peerSignPub: meta.pubSign,
      peerDhPub: meta.pubDh,
      lastTurn: 0,
      lastHash: incomingHash,
      lastVaultA: env.vaultA,
      lastVaultB: "",
    };
    saveSession(session);
    return {
      gameId: meta.gameId,
      game: meta.game,
      turn: 0,
      seat: 1,
      isJoin: true,
      publicState: JSON.parse(env.pub) as Pub,
      privateState: null,
    };
  }

  if (meta.turn <= existing.lastTurn) {
    throw Error("Stale or replayed turn link.");
  }
  if (meta.prevHash !== existing.lastHash) {
    throw Error("Turn history mismatch (forked link detected).");
  }
  if (existing.peerSignPub) {
    if (!sameJwk(existing.peerSignPub, meta.pubSign)) {
      throw Error("Unexpected sender signature key.");
    }
  } else {
    existing.peerSignPub = meta.pubSign;
    existing.peerDhPub = meta.pubDh;
  }

  const sessionKey = await deriveSessionKey(
    existing.dhPriv,
    existing.peerDhPub!,
    existing.gameId,
  );
  const publicState = JSON.parse(
    await aesDecrypt(sessionKey, env.pub, PUB_AAD),
  ) as Pub;

  const myVault = existing.seat === 0 ? env.vaultA : env.vaultB;
  let privateState: Priv | null = null;
  if (myVault) {
    const vaultKey = await importAes(unpack(existing.vaultKey));
    privateState = JSON.parse(
      await aesDecrypt(vaultKey, myVault, VAULT_AAD),
    ) as Priv;
  }

  existing.lastTurn = meta.turn;
  existing.lastHash = incomingHash;
  existing.lastVaultA = env.vaultA;
  existing.lastVaultB = env.vaultB;
  saveSession(existing);

  return {
    gameId: meta.gameId,
    game: meta.game,
    turn: meta.turn,
    seat: existing.seat,
    isJoin: false,
    publicState,
    privateState,
  };
}

export async function advanceEnvelope<Pub, Priv>(
  gameId: string,
  nextPublic: Pub,
  nextPrivate: Priv,
  passphraseOverride?: string,
): Promise<{ fragment: string }> {
  const session = loadSession(gameId);
  if (!session) throw Error("Match session not found.");
  if (!session.peerDhPub) {
    throw Error("Opponent key missing; wait for them to join first.");
  }

  const vaultKey = await importAes(unpack(session.vaultKey));
  const myVaultBytes = isEmptyPrivate(nextPrivate)
    ? null
    : await aesEncryptBytes(
        vaultKey,
        enc.encode(JSON.stringify(nextPrivate)),
        VAULT_AAD,
      );
  const myVaultStr = myVaultBytes ? pack(myVaultBytes) : "";

  const vaultABytes =
    session.seat === 0
      ? myVaultBytes
      : session.lastVaultA
        ? unpack(session.lastVaultA)
        : null;
  const vaultBBytes =
    session.seat === 1
      ? myVaultBytes
      : session.lastVaultB
        ? unpack(session.lastVaultB)
        : null;
  const vaultA = session.seat === 0 ? myVaultStr : session.lastVaultA;
  const vaultB = session.seat === 1 ? myVaultStr : session.lastVaultB;

  const sessionKey = await deriveSessionKey(
    session.dhPriv,
    session.peerDhPub,
    session.gameId,
  );
  const encryptedPubBytes = await aesEncryptBytes(
    sessionKey,
    enc.encode(JSON.stringify(nextPublic)),
    PUB_AAD,
  );

  const passphrase = getEffectivePassphrase(passphraseOverride);
  const myRec = passphrase
    ? await buildRecoveryBlob(session, passphrase)
    : session.seat === 0
      ? session.lastRecoveryA
      : session.lastRecoveryB;
  const recoveryA = session.seat === 0 ? myRec : session.lastRecoveryA;
  const recoveryB = session.seat === 1 ? myRec : session.lastRecoveryB;

  const turn = session.lastTurn + 1;
  const prevHashBytes = session.lastHash
    ? unpack(session.lastHash).slice(0, 16)
    : null;
  const fragment = await encodeV3({
    gameId: session.gameId,
    game: session.game,
    turn,
    prevHashBytes,
    pubSign: session.signPub,
    pubDh: session.dhPub,
    pubBytes: encryptedPubBytes,
    vaultA: vaultABytes,
    vaultB: vaultBBytes,
    recoveryA,
    recoveryB,
    signPriv: session.signPriv,
  });
  const lastHash = await sha256Short(fragment);

  session.lastTurn = turn;
  session.lastHash = lastHash;
  session.lastVaultA = vaultA;
  session.lastVaultB = vaultB;
  if (recoveryA) session.lastRecoveryA = recoveryA;
  if (recoveryB) session.lastRecoveryB = recoveryB;
  saveSession(session);

  return { fragment };
}

export function detectInAppBrowser(ua?: string): boolean {
  if (ua === undefined && native) return false;
  const target = ua ?? (typeof navigator !== "undefined" ? navigator.userAgent : "");
  return /WhatsApp|Instagram|FBAN|FBAV|FB_IAB|Line\/|Snapchat|TikTok|Bytedance|; wv\)/i.test(
    target,
  );
}

async function derivePassphraseKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    "raw",
    enc.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function exportMatchBackup(
  gameId: string,
  passphrase: string,
): Promise<string> {
  const session = loadSession(gameId);
  if (!session) throw Error("Match session not found.");
  if (!passphrase) throw Error("Passphrase required.");
  const salt = random(16);
  const key = await derivePassphraseKey(passphrase, salt);
  const wrapped = await aesEncrypt(key, JSON.stringify(session), VAULT_AAD);
  return `${BACKUP_PREFIX}${pack(salt)}.${wrapped}`;
}

export async function importMatchBackup(
  backup: string,
  passphrase: string,
): Promise<string> {
  if (!backup.startsWith(BACKUP_PREFIX)) throw Error("Invalid backup code.");
  const [saltStr, payload] = backup.slice(BACKUP_PREFIX.length).split(".");
  if (!saltStr || !payload) throw Error("Invalid backup code.");
  const key = await derivePassphraseKey(passphrase, unpack(saltStr));
  const session = JSON.parse(
    await aesDecrypt(key, payload, VAULT_AAD),
  ) as LocalSession;
  if (!session?.gameId || !session.vaultKey || !session.signPriv) {
    throw Error("Corrupted backup payload.");
  }
  saveSession(session);
  return session.gameId;
}
