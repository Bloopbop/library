import { ascii, box, described, full, none, u16, u32 } from '../lib/boxes';
import type { Sound } from './sound';

const BITRATES = {
  // Thousands of bits a second, by the number in the frame. MPEG 1, then MPEG 2 and 2.5, both Layer III.
  1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const RATES = [44100, 48000, 32000];

interface Frame {
  size: number;
  rate: number;
  samples: number;
  channels: number;
  /** Bytes from its start to where a note about the whole file may be. */
  note: number;
}

/** The frame that starts here, if one does. */
export function frameAt(bytes: Uint8Array, at: number): Frame | null {
  if (bytes[at] !== 0xff || (bytes[at + 1] & 0xe6) !== 0xe2) return null; // Sync, and Layer III.
  const version = (bytes[at + 1] >> 3) & 3; // 3 is MPEG 1, 2 is MPEG 2, 0 is MPEG 2.5.
  const [bits, hertz] = [bytes[at + 2] >> 4, (bytes[at + 2] >> 2) & 3];
  if (version === 1 || hertz === 3 || bits === 0 || bits === 15) return null;
  const first = version === 3;
  const rate = RATES[hertz] / (first ? 1 : version === 2 ? 2 : 4);
  const channels = bytes[at + 3] >> 6 === 3 ? 1 : 2;
  const samples = first ? 1152 : 576;
  const size = Math.floor(((samples / 8) * BITRATES[first ? 1 : 2][bits] * 1000) / rate) + ((bytes[at + 2] >> 1) & 1);
  return { size, rate, samples, channels, note: 4 + (first ? (channels === 1 ? 17 : 32) : channels === 1 ? 9 : 17) };
}

/** Bytes looked at together, and how many more a frame, or what describes a tag, may need. */
const WINDOW = 4 * 2 ** 20;
const MARGIN = 8192;
/** How much that isn't sound to look past, before a file has any and after. */
const LOST = { before: 1_000_000, after: 100_000 };

/** Looks through an MP3 file for its frames. Null if it isn't one, or isn't one all the way. */
export async function readMp3(file: Blob, progress: (bytes: number) => void = () => {}): Promise<Sound | null> {
  let sizes = new Uint32Array(Math.ceil(file.size / 200) + 16);
  const runs: Sound['runs'] = [];
  let kind: Frame | undefined;
  let count = 0;
  let end = 0; // Of the last frame.
  let bytes = new Uint8Array(0);
  let start = 0; // Where `bytes` is in the file.
  for (let at = 0; at < file.size - 4; ) {
    if (at < start || (at + MARGIN > start + bytes.length && start + bytes.length < file.size)) {
      bytes = new Uint8Array(await file.slice(at, at + WINDOW).arrayBuffer());
      start = at;
      progress(at);
    }
    const here = at - start;
    const tag = tagAt(bytes, here);
    if (tag) {
      at += tag;
      continue;
    }
    const frame = frameAt(bytes, here);
    const next = here + (frame?.size ?? 0);
    const fits = frame && (!kind || (frame.rate === kind.rate && frame.samples === kind.samples && frame.channels === kind.channels));
    // Any few bytes can look like the start of a frame, so after something else two in a row are wanted.
    if (!fits || !(end === at || next >= bytes.length || frameAt(bytes, next) || tagAt(bytes, next))) {
      at++;
      if (at - end > (count ? LOST.after : LOST.before)) break;
      continue;
    }
    if (at + frame.size > file.size) break; // Cut short.
    kind ??= frame;
    if (!count && isNote(bytes, here, frame)) {
      at += frame.size;
      continue;
    }
    if (count === sizes.length) sizes = longer(sizes);
    if (end === at && runs.length) runs[runs.length - 1].count++;
    else runs.push({ at, count: 1 });
    sizes[count++] = frame.size;
    at += frame.size;
    end = at;
  }
  if (!kind || count < 10 || file.size - end > LOST.after) return null;
  return { file, ...entriesOf(kind), mp3: true, kind: `mp3 ${kind.rate} ${kind.channels}`, rate: kind.rate, sizes: sizes.slice(0, count), lasts: [{ count, ticks: kind.samples }], runs };
}

function longer(sizes: Uint32Array): Uint32Array<ArrayBuffer> {
  const more = new Uint32Array(sizes.length * 2);
  more.set(sizes);
  return more;
}

/** Bytes to skip if a tag starts here: the title, the cover and so on. They can come between sounds, too. */
function tagAt(bytes: Uint8Array, at: number): number {
  const says = (s: string) => ascii(s).every((c, i) => bytes[at + i] === c);
  if (says('ID3')) return 10 + bytes.subarray(at + 6, at + 10).reduce((n, b) => n * 128 + (b & 127), 0) + (bytes[at + 5] & 16 ? 10 : 0);
  return says('TAG') ? 128 : 0;
}

/** A first frame with no sound in it, only a note of how long the file is. It would be heard as a moment's silence. */
function isNote(bytes: Uint8Array, at: number, frame: Frame): boolean {
  const word = (from: number) => String.fromCharCode(...bytes.subarray(at + from, at + from + 4));
  return ['Xing', 'Info'].includes(word(frame.note)) || word(36) === 'VBRI';
}

/** What an MP4 file says of the sound in it when that's MP3, and what a QuickTime file does. */
function entriesOf({ rate, samples, channels }: Frame): Pick<Sound, 'entry' | 'quicktime'> {
  const start = (version: number, coded: number) => [...none(6), ...u16(1), ...u16(version), ...none(6), ...u16(channels), ...u16(16), ...u16(coded), ...none(2), ...u16(rate), ...none(2)];
  const about = described(3, ...u16(1), 0, ...described(4, samples === 1152 ? 0x6b : 0x69, 0x15, ...none(11)), ...described(6, 2));
  return {
    entry: box('mp4a', start(0, 0), full('esds', 0, 0, about)),
    // Frames differ in size, which is said with 65534.
    quicktime: box('.mp3', start(1, 0xfffe), u32(samples), none(8), u32(2)),
  };
}
