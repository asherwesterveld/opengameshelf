import { encode, extend, replay, type Log } from "./game";
const text = new TextEncoder();
function decode(s: string) {
  const bytes = Uint8Array.from(
    atob(s.replaceAll("-", "+").replaceAll("_", "/")),
    (c) => c.charCodeAt(0),
  );
  if (encode(bytes) !== s) throw Error("Invalid encoding");
  return bytes;
}
function key(s: string) {
  if (s.length !== 43) throw Error("Invalid key");
  return crypto.subtle.importKey("raw", decode(s), "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}
const params = (iv: Uint8Array<ArrayBuffer>) => ({
  name: "AES-GCM",
  iv,
  additionalData: text.encode("d1"),
});
export async function pack(log: Log, k: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    params(iv),
    await key(k),
    text.encode(JSON.stringify({ id: log.id, m: log.m })),
  );
  return `d1.${encode(iv)}.${encode(new Uint8Array(cipher))}`;
}
export async function unpack(fragment: string, k: string) {
  if (fragment.length > 1500 || !/^d1\.[\w-]{16}\.[\w-]+$/.test(fragment))
    throw Error("Invalid link");
  const [, iv, body] = fragment.split(".");
  const bytes = await crypto.subtle.decrypt(
    params(decode(iv)),
    await key(k),
    decode(body),
  );
  return replay(JSON.parse(new TextDecoder().decode(bytes)));
}
// Reopening the last incoming message should recover the same outgoing link.
export async function receive(log: Log, previous: Log | null) {
  if (!previous) {
    if (log.m.length !== 1) throw Error("Missing browser history");
  } else if (previous.m.length > log.m.length) {
    await extend(log, previous, log.m.length % 2);
    return "resend";
  } else await extend(previous, log, previous.m.length % 2);
  return "play";
}
