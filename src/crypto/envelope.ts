import { decodeUtf8, enc, pack, random, unpack } from "./legacy";
import { native } from "../platform";

export type EnvelopeMeta = {
  v: 2;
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
const HKDF_INFO = enc.encode("ogs/e2/session");
const BACKUP_PREFIX = "ogsk1.";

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

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(text));
  return pack(new Uint8Array(digest));
}

async function importAes(rawKey: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

async function aesEncrypt(
  key: CryptoKey,
  plaintext: string,
  aad: Uint8Array<ArrayBuffer>,
): Promise<string> {
  const iv = random(12);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad },
    key,
    enc.encode(plaintext),
  );
  const combined = new Uint8Array(iv.length + ct.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(ct), iv.length);
  return pack(combined);
}

async function aesDecrypt(
  key: CryptoKey,
  encoded: string,
  aad: Uint8Array<ArrayBuffer>,
): Promise<string> {
  const bytes = unpack(encoded);
  if (bytes.length < 28) throw Error("Ciphertext too short");
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes.slice(0, 12), additionalData: aad },
    key,
    bytes.slice(12),
  );
  return decodeUtf8(new Uint8Array(pt));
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

async function signBody(
  privJwk: JsonWebKey,
  body: { meta: EnvelopeMeta; pub: string; vaultA: string; vaultB: string },
): Promise<string> {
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
    enc.encode(canonical(body)),
  );
  return pack(new Uint8Array(sig));
}

async function verifyBody(env: EnvelopePayload): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    "jwk",
    cleanJwk(env.meta.pubSign),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  return crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    unpack(env.sig),
    enc.encode(canonical(env)),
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

function encodeEnvelope(env: EnvelopePayload): string {
  return "e2." + pack(enc.encode(JSON.stringify(env)));
}

function decodeEnvelope(fragment: string): EnvelopePayload {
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
  const env = decodeEnvelope(fragment);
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
): Promise<{ fragment: string; gameId: string }> {
  const gameId = pack(random(6));
  const vaultKeyBytes = random(32);
  const vaultKey = await importAes(vaultKeyBytes);
  const sign = await generateSigningPair();
  const dh = await generateDhPair();

  const vaultA = await aesEncrypt(
    vaultKey,
    JSON.stringify(privateStateA),
    VAULT_AAD,
  );
  const meta: EnvelopeMeta = {
    v: 2,
    gameId,
    game,
    turn: 0,
    prevHash: "",
    pubSign: sign.pub,
    pubDh: dh.pub,
  };
  const body = {
    meta,
    pub: JSON.stringify(initialPublic),
    vaultA,
    vaultB: "",
  };
  const sig = await signBody(sign.priv, body);
  const env: EnvelopePayload = { ...body, sig };
  const fragment = encodeEnvelope(env);
  const lastHash = await sha256(fragment);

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
  });

  return { fragment, gameId };
}

export async function openEnvelope<Pub = unknown, Priv = unknown>(
  fragment: string,
): Promise<OpenedEnvelope<Pub, Priv>> {
  const env = decodeEnvelope(fragment);
  const valid = await verifyBody(env);
  if (!valid) throw Error("Invalid envelope signature");

  const { meta } = env;
  const existing = loadSession(meta.gameId);
  const incomingHash = await sha256(fragment);

  // Joining Player B on Turn 0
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

  // Anti-replay / anti-fork check
  if (meta.turn <= existing.lastTurn) {
    throw Error("Stale or replayed turn link.");
  }
  if (meta.prevHash !== existing.lastHash) {
    throw Error("Turn history mismatch (forked link detected).");
  }
  // Pin opponent signing key on first reply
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
): Promise<{ fragment: string }> {
  const session = loadSession(gameId);
  if (!session) throw Error("Match session not found.");
  if (!session.peerDhPub) {
    throw Error("Opponent key missing; wait for them to join first.");
  }

  const vaultKey = await importAes(unpack(session.vaultKey));
  const myVault = await aesEncrypt(
    vaultKey,
    JSON.stringify(nextPrivate),
    VAULT_AAD,
  );
  const vaultA = session.seat === 0 ? myVault : session.lastVaultA;
  const vaultB = session.seat === 1 ? myVault : session.lastVaultB;

  const sessionKey = await deriveSessionKey(
    session.dhPriv,
    session.peerDhPub,
    session.gameId,
  );
  const encryptedPub = await aesEncrypt(
    sessionKey,
    JSON.stringify(nextPublic),
    PUB_AAD,
  );

  const turn = session.lastTurn + 1;
  const meta: EnvelopeMeta = {
    v: 2,
    gameId: session.gameId,
    game: session.game,
    turn,
    prevHash: session.lastHash,
    pubSign: session.signPub,
    pubDh: session.dhPub,
  };
  const body = { meta, pub: encryptedPub, vaultA, vaultB };
  const sig = await signBody(session.signPriv, body);
  const env: EnvelopePayload = { ...body, sig };
  const fragment = encodeEnvelope(env);
  const lastHash = await sha256(fragment);

  session.lastTurn = turn;
  session.lastHash = lastHash;
  session.lastVaultA = vaultA;
  session.lastVaultB = vaultB;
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
