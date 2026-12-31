export type BleEnvelope = {
  id: string;
  from: string;
  to?: string;
  body: unknown;
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function chunkEnvelope(
  env: BleEnvelope,
  maxBytes = 180,
): Uint8Array[] {
  if (maxBytes < 16) throw Error("maxBytes must be at least 16");
  const full = encoder.encode(JSON.stringify(env) + "\n");
  const chunks: Uint8Array[] = [];
  for (let i = 0; i < full.length; i += maxBytes) {
    chunks.push(full.slice(i, i + maxBytes));
  }
  return chunks;
}

export class FrameReassembler {
  private buffers = new Map<string, number[]>();

  push(peerId: string, chunk: Uint8Array | number[]): BleEnvelope[] {
    let buf = this.buffers.get(peerId);
    if (!buf) {
      buf = [];
      this.buffers.set(peerId, buf);
    }
    const frames: BleEnvelope[] = [];
    for (let i = 0; i < chunk.length; i++) {
      const byte = chunk[i];
      if (byte === 10) {
        // '\n' delimiter
        if (buf.length > 0) {
          try {
            const text = decoder.decode(new Uint8Array(buf));
            const parsed = JSON.parse(text) as BleEnvelope;
            if (parsed && typeof parsed === "object" && "from" in parsed) {
              frames.push(parsed);
            }
          } catch {
            // drop malformed frame
          }
          buf.length = 0;
        }
      } else {
        buf.push(byte);
      }
    }
    return frames;
  }

  clear(peerId?: string) {
    if (peerId) this.buffers.delete(peerId);
    else this.buffers.clear();
  }
}
