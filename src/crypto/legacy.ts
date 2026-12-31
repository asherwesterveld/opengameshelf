export const enc = new TextEncoder();
const dec = new TextDecoder();
const aadTriplet = enc.encode("ogs/triplet/t1");
const aadTable = enc.encode("ogs/table/g1");

export function random(n: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(n));
  crypto.getRandomValues(bytes);
  return bytes;
}

export function pack(bytes: Uint8Array | number[]): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = "";
  for (let i = 0; i < arr.length; i++) {
    bin += String.fromCharCode(arr[i]);
  }
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function unpack(text: string): Uint8Array<ArrayBuffer> {
  const raw = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) {
    bytes[i] = raw.charCodeAt(i);
  }
  if (pack(bytes) !== text) throw Error("Invalid base64url encoding");
  return bytes;
}

export async function crypt(
  op: "encrypt" | "decrypt",
  key: string,
  iv: Uint8Array<ArrayBuffer>,
  data: Uint8Array<ArrayBuffer>,
  protocol: "t1" | "g1" = "t1",
): Promise<Uint8Array<ArrayBuffer>> {
  const k = await crypto.subtle.importKey(
    "raw",
    unpack(key),
    "AES-GCM",
    false,
    [op],
  );
  const out = await crypto.subtle[op](
    {
      name: "AES-GCM",
      iv,
      additionalData: protocol === "t1" ? aadTriplet : aadTable,
    },
    k,
    data,
  );
  return new Uint8Array(out);
}

export function decodeUtf8(bytes: Uint8Array): string {
  return dec.decode(bytes);
}
