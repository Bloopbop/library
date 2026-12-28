// The parts an MP4 file is made of: boxes, each with a length and a name, inside one another.

type Bytes = Uint8Array | number[];

export const u16 = (n: number) => [(n >>> 8) & 255, n & 255];
export const u32 = (n: number) => [...u16(n >>> 16), ...u16(n)];
export const u64 = (n: number) => [...u32(Math.floor(n / 2 ** 32)), ...u32(n)];
export const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
export const none = (bytes: number) => new Array<number>(bytes).fill(0);
/** Neither turned nor scaled: every track has to say so, even one that's only heard. */
export const UNTURNED = [1, 0, 0, 0, 1, 0, 0, 0, 0x4000].flatMap((n, i) => u32(i % 4 ? n : n * 0x10000));

/** A box: its length, then its name, then what it holds. */
export function box(name: string, ...content: Bytes[]): Uint8Array<ArrayBuffer> {
  return join([u32(8 + content.reduce((n, c) => n + c.length, 0)), ascii(name), ...content]);
}
/** A box that starts with a version and flags. */
export const full = (name: string, version: number, flags: number, ...content: Bytes[]) => box(name, u32(version * 2 ** 24 + flags), ...content);
/** A part of the sound's description, in the older style of box it is written in. */
export const described = (tag: number, ...content: number[]) => [tag, content.length, ...content];

export function join(parts: Bytes[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
