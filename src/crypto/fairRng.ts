import { enc, pack, random, unpack } from "./legacy";

export async function commitRoll(): Promise<{ seed: string; commit: string }> {
  const seed = pack(random(16));
  const digest = await crypto.subtle.digest(
    "SHA-256",
    enc.encode("ogs/rng/v1:" + seed),
  );
  return { seed, commit: pack(new Uint8Array(digest)) };
}

export async function verifyRoll(
  seed: string,
  commit: string,
): Promise<boolean> {
  try {
    unpack(seed);
    const digest = await crypto.subtle.digest(
      "SHA-256",
      enc.encode("ogs/rng/v1:" + seed),
    );
    return pack(new Uint8Array(digest)) === commit;
  } catch {
    return false;
  }
}

export async function combineRoll(
  seedA: string,
  seedB: string,
  sides = 6,
): Promise<number> {
  if (!Number.isInteger(sides) || sides < 2 || sides > 256) {
    throw Error("Invalid die sides");
  }
  const digest = new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      enc.encode(`${seedA}:${seedB}`),
    ),
  );
  const value = ((digest[0] << 24) | (digest[1] << 16) | (digest[2] << 8) | digest[3]) >>> 0;
  return 1 + (value % sides);
}
