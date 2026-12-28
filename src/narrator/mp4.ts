// AAC sound in a fragmented MP4 file, written as it is made. Only what Safari's Media Source needs.

/** Samples in each frame of AAC. */
export const FRAME = 1024;
const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000];

const u16 = (n: number) => [(n >>> 8) & 255, n & 255];
const u32 = (n: number) => [...u16(n >>> 16), ...u16(n)];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const none = (bytes: number) => new Array<number>(bytes).fill(0);
/** Neither turned nor scaled: every track has to say so, even one that's only heard. */
const UNTURNED = [1, 0, 0, 0, 1, 0, 0, 0, 0x4000].flatMap((n, i) => u32(i % 4 ? n : n * 0x10000));

/** A box: its length, then its name, then what it holds. */
function box(name: string, ...content: (Uint8Array | number[])[]): Uint8Array<ArrayBuffer> {
  const length = 8 + content.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(length);
  out.set([...u32(length), ...ascii(name)]);
  let at = 8;
  for (const c of content) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}
/** A box that starts with a version and flags. */
const full = (name: string, version: number, flags: number, ...content: (Uint8Array | number[])[]) => box(name, u32(version * 2 ** 24 + flags), ...content);
/** A part of the sound's description, in the older style of box it is written in. */
const described = (tag: number, ...content: number[]) => [tag, content.length, ...content];

/** What comes before any sound: one voice, in AAC. */
export function opening(rate: number): Uint8Array<ArrayBuffer> {
  const known = RATES.indexOf(rate);
  if (known < 0) throw new Error(`AAC has no ${rate} Hz.`);
  // Kind 2 (AAC-LC) in five bits, the rate in four, one channel in four.
  const aac = u16((2 << 11) | (known << 7) | (1 << 3));
  const esds = described(3, ...u16(1), 0, ...described(4, 0x40, 0x15, ...none(11), ...described(5, ...aac)), ...described(6, 2));
  const sound = box('mp4a', none(6), u16(1), none(8), u16(1), u16(16), none(4), u16(rate), none(2), full('esds', 0, 0, esds));
  const table = box('stbl', full('stsd', 0, 0, u32(1), sound), full('stts', 0, 0, u32(0)), full('stsc', 0, 0, u32(0)), full('stsz', 0, 0, none(8)), full('stco', 0, 0, u32(0)));
  const media = box(
    'mdia',
    full('mdhd', 0, 0, none(8), u32(rate), u32(0), u16(0x55c4), u16(0)), // The language: undetermined.
    full('hdlr', 0, 0, none(4), ascii('soun'), none(13)),
    box('minf', full('smhd', 0, 0, none(4)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), table),
  );
  const track = box('trak', full('tkhd', 0, 7, none(8), u32(1), none(20), u16(0x100), none(2), UNTURNED, none(8)), media);
  return join([
    box('ftyp', ascii('iso5'), u32(512), ascii('iso5iso6mp41')),
    box('moov', full('mvhd', 0, 0, none(8), u32(rate), u32(0), u32(0x10000), u16(0x100), none(10), UNTURNED, none(24), u32(2)), track, box('mvex', full('trex', 0, 0, u32(1), u32(1), u32(FRAME), none(8)))),
  ]);
}

/** Frames of sound, starting `at` samples in. */
export function sounds(frames: Uint8Array[], at: number): Uint8Array<ArrayBuffer> {
  const moof = (offset: number) =>
    box(
      'moof',
      full('mfhd', 0, 0, u32(Math.floor(at / FRAME) + 1)),
      box('traf', full('tfhd', 0, 0x20000, u32(1)), full('tfdt', 1, 0, u32(Math.floor(at / 2 ** 32)), u32(at)), full('trun', 0, 0x201, u32(frames.length), u32(offset), frames.flatMap((f) => u32(f.length)))),
    );
  // Where the sound itself starts, counted from the start of this: after the moof, and the length and name of the mdat.
  return join([moof(moof(0).length + 8), box('mdat', ...frames)]);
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
