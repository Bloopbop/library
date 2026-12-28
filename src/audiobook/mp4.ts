import type { Sound } from './sound';

const text = (bytes: DataView, at: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => bytes.getUint8(at + i)));

interface Box {
  name: string;
  /** Where what it holds starts and ends. */
  from: number;
  to: number;
}

/** The boxes in part of a file, one after the other. */
function* boxesIn(bytes: DataView, from: number, to: number): Generator<Box> {
  for (let at = from; at + 8 <= to; ) {
    const short = bytes.getUint32(at);
    const head = short === 1 ? 16 : 8;
    const size = short === 1 ? Number(bytes.getBigUint64(at + 8)) : short || to - at;
    if (size < head || at + size > to) return;
    yield { name: text(bytes, at + 4), from: at + head, to: at + size };
    at += size;
  }
}

/** A box inside others, by their names in turn: "mdia/minf/stbl". */
function find(bytes: DataView, within: Box, path: string): Box | undefined {
  let found: Box | undefined = within;
  for (const name of path.split('/')) found = found && [...boxesIn(bytes, found.from, found.to)].find((b) => b.name === name);
  return found;
}

/** The index of an MP4 file, wherever it is in it. */
async function indexOf(file: Blob): Promise<DataView | null> {
  for (let at = 0; at + 8 <= file.size; ) {
    const head = new DataView(await file.slice(at, at + 16).arrayBuffer());
    const short = head.getUint32(0);
    const size = short === 1 && head.byteLength === 16 ? Number(head.getBigUint64(8)) : short || file.size - at;
    if (size < 8) return null;
    if (text(head, 4) === 'moov') return new DataView(await file.slice(at, at + size).arrayBuffer());
    at += size;
  }
  return null;
}

/** Sounds only the shop's own app can play. */
const LOCKED = ['drms', 'enca', 'aavd', 'aax '];

/** Reads where the frames are in an MP4 file: .m4b, .m4a. Null if it holds no sound that can be read this way. */
export async function readMp4(file: Blob): Promise<Sound | 'locked' | null> {
  const bytes = await indexOf(file);
  if (!bytes) return null;
  const moov = [...boxesIn(bytes, 0, bytes.byteLength)][0];
  const media = [...boxesIn(bytes, moov.from, moov.to)]
    .filter((b) => b.name === 'trak')
    .map((trak) => find(bytes, trak, 'mdia'))
    .find((mdia) => {
      const handler = mdia && find(bytes, mdia, 'hdlr');
      return handler && text(bytes, handler.from + 8) === 'soun';
    });
  const table = media && find(bytes, media, 'minf/stbl');
  const about = media && find(bytes, media, 'mdhd');
  if (!table || !about) return null;
  const boxes = new Map([...boxesIn(bytes, table.from, table.to)].map((b) => [b.name, b.from + 4])); // Past the version and flags.
  const [described, timed, grouped, sized] = ['stsd', 'stts', 'stsc', 'stsz'].map((name) => boxes.get(name));
  const placed = boxes.get('stco') ?? boxes.get('co64');
  if (!described || !timed || !grouped || !sized || !placed) return null;
  const entry = new Uint8Array(bytes.buffer, described + 4, bytes.getUint32(described + 4)).slice();
  const name = text(bytes, described + 8);
  if (LOCKED.includes(name)) return 'locked';
  const count = bytes.getUint32(sized + 4);
  // In pieces, as in a stream saved from the web: its index says nothing of where they are.
  if (!count || bytes.getUint32(described) !== 1) return null;

  const same = bytes.getUint32(sized);
  const sizes = new Uint32Array(count);
  for (let i = 0; i < count; i++) sizes[i] = same || bytes.getUint32(sized + 8 + i * 4);
  const list = (at: number, width: number) => Array.from({ length: bytes.getUint32(at) }, (_, i) => Array.from({ length: width }, (_, j) => bytes.getUint32(at + 4 + (i * width + j) * 4)));
  const groups = list(grouped, 3);
  const chunks = bytes.getUint32(placed);
  const wide = boxes.has('co64');
  const runs: Sound['runs'] = [];
  let group = 0;
  let end = 0;
  let frame = 0;
  for (let i = 0; i < chunks && frame < count; i++) {
    if (groups[group + 1]?.[0] === i + 1) group++;
    const inside = Math.min(groups[group][1], count - frame);
    const at = wide ? Number(bytes.getBigUint64(placed + 4 + i * 8)) : bytes.getUint32(placed + 4 + i * 4);
    if (runs.length && at === end) runs[runs.length - 1].count += inside;
    else runs.push({ at, count: inside });
    end = at;
    for (let k = 0; k < inside; k++) end += sizes[frame++];
  }
  if (frame < count || end > file.size) return null;
  const rate = bytes.getUint32(about.from + (bytes.getUint8(about.from) === 1 ? 20 : 12));
  const lasts = list(timed, 2).map(([n, ticks]) => ({ count: n, ticks }));
  const { code, settings } = describe(entry);
  const mp3 = name === '.mp3' || code === 0x6b || code === 0x69;
  return { file, entry, mp3, kind: `${name} ${rate} ${code} ${settings}`, rate, sizes, lasts, runs };
}

/** What an MP4 file says of the sound in it: a number for its kind, and what a player has to know to play it. */
function describe(entry: Uint8Array): { code: number; settings: string } {
  const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  let at = String.fromCharCode(...entry).indexOf('esds') + 8;
  let code = 0;
  if (at < 8) return { code, settings: hex(entry) };
  // Three parts, each inside the last. A part starts with its number, its length, and some bytes of its own.
  // The rest of the description, such as the bitrate, may differ between files that can be joined.
  for (const [part, own] of [[3, 3], [4, 13], [5, 0]]) {
    if (entry[at++] !== part) return { code, settings: '' };
    let length = 0;
    for (let more = true; more; at++) {
      length = length * 128 + (entry[at] & 127);
      more = entry[at] > 127;
    }
    if (part === 4) code = entry[at];
    if (part === 5) return { code, settings: hex(entry.subarray(at, at + length)) };
    at += own;
  }
  return { code, settings: '' };
}
