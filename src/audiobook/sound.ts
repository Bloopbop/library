import { ascii, box, full, none, u16, u32, u64, UNTURNED } from '../lib/boxes';

/**
 * A recording as its frames: the short pieces, a few hundredths of a second each, that MP3
 * and AAC are made of. Knowing where each one is makes it possible to join many files into
 * one, and to cut a piece out, without touching the sound itself.
 */
export interface Sound {
  file: Blob;
  /** What kind of sound it is, as an MP4 file says it. */
  entry: Uint8Array;
  /** The same as a QuickTime file says it, for MP3: some players know it only that way. */
  quicktime?: Uint8Array;
  /** The same for sounds that can be joined. */
  kind: string;
  mp3: boolean;
  /** Ticks in a second. */
  rate: number;
  /** Bytes in each frame. */
  sizes: Uint32Array;
  /** How many ticks frames last: so many of them, this long each. */
  lasts: { count: number; ticks: number }[];
  /** Frames that lie one after the other in the file, and where they start. */
  runs: { at: number; count: number }[];
}

export function secondsIn({ lasts, rate }: Sound): number {
  return lasts.reduce((n, { count, ticks }) => n + count * ticks, 0) / rate;
}

/** The part of a sound between two times, in seconds. */
export function part(sound: Sound, from: number, to: number): Sound {
  const [first, end] = [frameAt(sound, from), frameAt(sound, to) + 1];
  return { ...sound, sizes: sound.sizes.subarray(first, end), lasts: slice(sound.lasts, first, end), runs: runsOf(sound, first, end) };
}

function frameAt({ lasts, rate, sizes }: Sound, seconds: number): number {
  let [frame, left] = [0, Math.max(0, seconds * rate)];
  for (const { count, ticks } of lasts) {
    if (left < count * ticks) return frame + Math.floor(left / ticks);
    left -= count * ticks;
    frame += count;
  }
  return Math.max(0, sizes.length - 1);
}

/** The frames from one to another, out of a list that says how many come one after the other. */
function slice<T extends { count: number }>(list: T[], first: number, end: number): T[] {
  const found: T[] = [];
  let at = 0;
  for (const item of list) {
    const count = Math.min(end, at + item.count) - Math.max(first, at);
    if (count > 0) found.push({ ...item, count });
    at += item.count;
  }
  return found;
}

function runsOf({ runs, sizes }: Sound, first: number, end: number): Sound['runs'] {
  const found = slice(runs, first, end);
  // The first of them may start part-way through its run.
  let run = 0;
  let before = 0;
  while (runs[run] && before + runs[run].count <= first) before += runs[run++].count;
  if (found[0]) found[0].at += sizes.subarray(before, first).reduce((n, size) => n + size, 0);
  return found;
}

/** Frames written together. A player reads at least this many at a time. */
const TOGETHER = 40;

/**
 * Sounds of one kind, one after the other, as a single MP4 or QuickTime file: an index, and
 * then the sounds as they lie in their own files. Nothing is copied until the file is read.
 */
export function asOneFile(sounds: Sound[], form: 'mp4' | 'quicktime' = 'mp4'): Blob {
  const { rate } = sounds[0];
  const movie = form === 'quicktime';
  const entry = (movie && sounds[0].quicktime) || sounds[0].entry;
  const total = sounds.reduce((n, s) => n + s.sizes.length, 0);
  const sizes = new DataView(new ArrayBuffer(total * 4));
  const lasts: Sound['lasts'] = [];
  const pieces: Blob[] = [];
  const chunks: { at: number; count: number }[] = [];
  let [frame, at] = [0, 0];
  for (const sound of sounds) {
    for (const { count, ticks } of sound.lasts) {
      const last = lasts.at(-1);
      if (last?.ticks === ticks) last.count += count;
      else lasts.push({ count, ticks });
    }
    let own = 0;
    for (const run of sound.runs) {
      const start = at;
      for (let done = 0; done < run.count; done += TOGETHER) {
        const count = Math.min(TOGETHER, run.count - done);
        chunks.push({ at, count });
        for (let i = 0; i < count; i++, own++, frame++) {
          sizes.setUint32(frame * 4, sound.sizes[own]);
          at += sound.sizes[own];
        }
      }
      pieces.push(sound.file.slice(run.at, run.at + at - start));
    }
  }
  const ticks = lasts.reduce((n, l) => n + l.count * l.ticks, 0);
  const table = (from: number) => {
    const where = new DataView(new ArrayBuffer(chunks.length * 8));
    chunks.forEach((c, i) => where.setBigUint64(i * 8, BigInt(from + c.at)));
    // Only where the number of frames changes from one group to the next.
    const groups = chunks.flatMap((c, i) => (c.count === chunks[i - 1]?.count ? [] : [[i + 1, c.count, 1]]));
    return box(
      'stbl',
      full('stsd', 0, 0, u32(1), entry),
      full('stts', 0, 0, u32(lasts.length), lasts.flatMap((l) => [...u32(l.count), ...u32(l.ticks)])),
      full('stsc', 0, 0, u32(groups.length), groups.flat().flatMap(u32)),
      full('stsz', 0, 0, u32(0), u32(total), new Uint8Array(sizes.buffer)),
      full('co64', 0, 0, u32(chunks.length), new Uint8Array(where.buffer)),
    );
  };
  const thousandths = Math.round((ticks / rate) * 1000);
  const index = (from: number) =>
    box(
      'moov',
      full('mvhd', 0, 0, none(8), u32(1000), u32(thousandths), u32(0x10000), u16(0x100), none(10), UNTURNED, none(24), u32(2)),
      box(
        'trak',
        full('tkhd', 0, 7, none(8), u32(1), none(4), u32(thousandths), none(12), u16(0x100), none(2), UNTURNED, none(8)),
        box(
          'mdia',
          full('mdhd', 1, 0, none(16), u32(rate), u64(ticks), u16(0x55c4), u16(0)), // The language: undetermined.
          full('hdlr', 0, 0, movie ? ascii('mhlr') : none(4), ascii('soun'), none(13)),
          box('minf', full('smhd', 0, 0, none(4)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), table(from)),
        ),
      ),
    );
  const opening = box('ftyp', ascii(movie ? 'qt  ' : 'M4A '), u32(512), ascii(movie ? 'qt  ' : 'M4A mp42isom'));
  // The name of the sounds' own box comes with its length in eight bytes, for more than 4 GB.
  const from = opening.length + index(0).length + 16;
  return new Blob([opening, index(from), new Uint8Array([...u32(1), ...ascii('mdat'), ...u64(at + 16)]), ...pieces], { type: movie ? 'video/quicktime' : 'audio/mp4' });
}
