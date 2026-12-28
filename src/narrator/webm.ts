// Opus sound in a WebM file, written as it is made. Only what Chrome's Media Source needs.

/** An element: its id, then its length, then what it holds. */
function element(id: number[], ...content: (Uint8Array | number[])[]): Uint8Array<ArrayBuffer> {
  const length = content.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(id.length + 4 + length);
  out.set(id);
  // The length, always in four bytes: 0001 marks that, leaving 28 bits.
  out.set([0x10 | (length >>> 24), (length >>> 16) & 255, (length >>> 8) & 255, length & 255], id.length);
  let at = id.length + 4;
  for (const c of content) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const uint = (n: number) => [Math.floor(n / 2 ** 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
function float(n: number): Uint8Array {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, n);
  return new Uint8Array(view.buffer);
}

/** What comes before any sound. `head` is the encoder's own description of it. */
export function opening(head: Uint8Array): Uint8Array<ArrayBuffer> {
  const file = element([0x1a, 0x45, 0xdf, 0xa3], element([0x42, 0x86], [1]), element([0x42, 0xf7], [1]), element([0x42, 0xf2], [4]), element([0x42, 0xf3], [8]), element([0x42, 0x82], ascii('webm')), element([0x42, 0x87], [4]), element([0x42, 0x85], [2]));
  const info = element([0x15, 0x49, 0xa9, 0x66], element([0x2a, 0xd7, 0xb1], uint(1_000_000)), element([0x4d, 0x80], ascii('Library')), element([0x57, 0x41], ascii('Library')));
  const track = element(
    [0xae],
    element([0xd7], [1]), // number
    element([0x73, 0xc5], [1]), // id
    element([0x83], [2]), // sound
    element([0x86], ascii('A_OPUS')),
    element([0x63, 0xa2], head),
    element([0xe1], element([0xb5], float(48_000)), element([0x9f], [1])),
  );
  // A segment of unknown length: more is always to come.
  const segment = [0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
  return join([file, new Uint8Array(segment), info, element([0x16, 0x54, 0xae, 0x6b], track)]);
}

/** Frames of sound, `step` milliseconds each, starting `at` milliseconds in. */
export function sounds(frames: Uint8Array[], at: number, step: number): Uint8Array<ArrayBuffer> {
  const clusters: Uint8Array[] = [];
  const most = Math.floor(30_000 / step); // A frame's time within its cluster has 16 bits.
  for (let from = 0; from < frames.length; from += most) {
    const blocks = frames.slice(from, from + most).map((frame, i) => element([0xa3], [0x81, ((i * step) >>> 8) & 255, (i * step) & 255, 0x80], frame));
    clusters.push(element([0x1f, 0x43, 0xb6, 0x75], element([0xe7], uint(at + from * step)), ...blocks));
  }
  return join(clusters);
}

function join(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
