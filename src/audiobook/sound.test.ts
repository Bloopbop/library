import { describe, expect, it } from 'vitest';
import { box } from '../lib/boxes';
import { inOrder, lookThrough, partNames } from './look';
import { readMp3 } from './mp3';
import { readMp4 } from './mp4';
import { asOneFile, part, secondsIn, type Sound } from './sound';

/** Frames of MPEG 1 Layer III at 44.1 kHz: 128 kbps, or 64. Each is filled with its own number, to tell them apart. */
function frames(from: number, count: number, sizes = [417, 208]): Uint8Array {
  const all = Array.from({ length: count }, (_, i) => {
    const size = sizes[i % sizes.length];
    const frame = new Uint8Array(size).fill((from + i) % 200);
    frame.set([0xff, 0xfb, size === 417 ? 0x90 : 0x50, 0xc4]);
    return frame;
  });
  return join(...all);
}
function join(...parts: (Uint8Array | string)[]): Uint8Array<ArrayBuffer> {
  return new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : [...p])));
}
/** A tag before the sound, with a title: the frames start after it, whatever bytes it holds. */
function tag(title: string): Uint8Array {
  const text = join('TIT2', new Uint8Array([0, 0, 0, title.length + 1, 0, 0, 0]), title);
  return join('ID3', new Uint8Array([3, 0, 0, 0, 0, 0, text.length]), text);
}
const file = (name: string, ...parts: (Uint8Array | string)[]) => new File([join(...parts)], name);
const FRAME = 1152 / 44100;

async function bytesOf(sound: Sound): Promise<number[]> {
  const bytes = new Uint8Array(await sound.file.arrayBuffer());
  const found: number[] = [];
  let i = 0;
  for (const run of sound.runs)
    for (let at = run.at, n = 0; n < run.count; n++) {
      expect(bytes[at]).toBe(0xff);
      found.push(bytes[at + 10]);
      at += sound.sizes[i++];
    }
  expect(i).toBe(sound.sizes.length);
  return found;
}

describe('MP3 files', () => {
  it('finds every frame, past tags and the note of how long the file is', async () => {
    const note = frames(0, 1, [417]);
    note.set([...'Xing'].map((c) => c.charCodeAt(0)), 21); // Where one channel's goes.
    const sound = await readMp3(file('a.mp3', tag('One'), note, frames(1, 50), 'TAG', new Uint8Array(125)));
    expect(sound?.sizes).toHaveLength(50);
    expect(await bytesOf(sound!)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
    expect(secondsIn(sound!)).toBeCloseTo(50 * FRAME);
  });

  it('goes on after bytes that are not sound', async () => {
    const sound = await readMp3(file('a.mp3', frames(1, 20), 'something else \xff\xfb\x90 here', frames(21, 20)));
    expect(sound?.runs).toHaveLength(2);
    expect(await bytesOf(sound!)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
  });

  it('refuses what is not MP3', async () => {
    expect(await readMp3(file('a.mp3', 'x'.repeat(5000)))).toBeNull();
    expect(await readMp3(file('a.mp3', frames(1, 5)))).toBeNull();
  });
});

describe('one file from many', () => {
  it('holds every frame in order, in both forms, and says how long it is', async () => {
    const parts = [file('a.mp3', tag('One'), frames(1, 60)), file('b.mp3', tag('Two'), frames(61, 45))];
    const sounds = (await Promise.all(parts.map((p) => readMp3(p)))) as Sound[];
    for (const form of ['mp4', 'quicktime'] as const) {
      const one = (await readMp4(asOneFile(sounds, form))) as Sound;
      expect(await bytesOf(one)).toEqual(Array.from({ length: 105 }, (_, i) => i + 1));
      expect(secondsIn(one)).toBeCloseTo(105 * FRAME);
      expect(one.kind.slice(0, 4)).toBe(form === 'mp4' ? 'mp4a' : '.mp3');
    }
  });

  it('gives any part of it as a file of its own', async () => {
    const sounds = [(await readMp3(file('a.mp3', frames(1, 100)))) as Sound, (await readMp3(file('b.mp3', frames(101, 90)))) as Sound];
    const one = (await readMp4(asOneFile(sounds))) as Sound;
    const clip = (await readMp4(asOneFile([part(one, 95 * FRAME + 0.001, 119 * FRAME + 0.001)]))) as Sound;
    expect(await bytesOf(clip)).toEqual(Array.from({ length: 25 }, (_, i) => i + 96));
    // Past the end, there is only what there is.
    expect(part(one, 180 * FRAME + 0.001, 999).sizes).toHaveLength(10);
  });

  it('says when a file is locked', async () => {
    const locked = asOneFile([(await readMp3(file('a.mp3', frames(1, 30)))) as Sound]);
    const bytes = join(new Uint8Array(await locked.arrayBuffer()));
    const at = new TextDecoder('latin1').decode(bytes).indexOf('mp4a');
    bytes.set([...'drms'].map((c) => c.charCodeAt(0)), at);
    expect(await readMp4(new Blob([bytes]))).toBe('locked');
    await expect(lookThrough([new File([bytes], 'Book.m4b')])).rejects.toThrow('Book.m4b is locked');
    expect(await readMp4(new Blob([box('ftyp', [1, 2, 3, 4])]))).toBeNull();
  });
});

describe('looking through the files of a book', () => {
  it('joins them in order, with a chapter for each', async () => {
    const found = await lookThrough([file('book 10.mp3', tag('The end'), frames(81, 40)), file('book 9.mp3', tag('The start'), frames(1, 80))]);
    expect(found.chapters.map((c) => c.title)).toEqual(['The start', 'The end']);
    expect(found.chapters[1].at).toBeCloseTo(80 * FRAME);
    expect(found.pieces).toHaveLength(1);
    expect(found.pieces[0].ways.map((w) => w.length)).toEqual([1, 1, 2]);
    const one = (await readMp4(found.pieces[0].ways[0][0].sound)) as Sound;
    expect((await bytesOf(one)).slice(0, 81)).toEqual(Array.from({ length: 81 }, (_, i) => i + 1));
  });

  it('keeps apart what cannot be joined', async () => {
    const other = frames(1, 30, [417]);
    for (let at = 0; at < other.length; at += 417) other[at + 3] = 0x04; // Two channels, not one.
    const found = await lookThrough([file('1.mp3', frames(1, 30)), file('2.mp3', other), file('3.mp3', other)]);
    expect(found.pieces.map((p) => Math.round(p.seconds / FRAME))).toEqual([30, 60]);
  });

  it('says plainly what it cannot use', async () => {
    await expect(lookThrough([file('Book.zip', 'PK\x03\x04', 'x'.repeat(50))])).rejects.toThrow('zip file');
    await expect(lookThrough([file('Book.aax', '\0\0\0\x20ftypaax ', 'x'.repeat(50))])).rejects.toThrow('locked');
    await expect(lookThrough([file('Notes.txt', 'x'.repeat(50))])).rejects.toThrow("Library can't play Notes.txt");
  });
});

describe('names and order', () => {
  const named = (...names: string[]) => names.map((name) => ({ file: { name }, title: '' }));

  it('puts files in order by their numbers, or by name', () => {
    expect(inOrder(named('Part 10.mp3', 'part 2.mp3', 'Part 1.mp3')).map((p) => p.file.name)).toEqual(['Part 1.mp3', 'part 2.mp3', 'Part 10.mp3']);
    expect(inOrder([{ file: { name: 'a' }, place: 20001 }, { file: { name: 'b' }, place: 10002 }]).map((p) => p.file.name)).toEqual(['b', 'a']);
    // Two files that both say they're the first say nothing.
    expect(inOrder([{ file: { name: 'b' }, place: 1 }, { file: { name: 'a' }, place: 1 }]).map((p) => p.file.name)).toEqual(['a', 'b']);
  });

  it('names chapters by title, or by what sets the file names apart', () => {
    expect(partNames([{ file: { name: '1' }, title: '01 - Fashion' }, { file: { name: '2' }, title: '02 - The Eye' }])).toEqual(['Fashion', 'The Eye']);
    expect(partNames(named('the_book_01.mp3', 'the_book_02.mp3', 'the_book_10.mp3'))).toEqual(['Part 1', 'Part 2', 'Part 10']);
    expect(partNames(named('Book - Chapter 1.mp3', 'Book - Chapter 2.mp3'))).toEqual(['Chapter 1', 'Chapter 2']);
    expect(partNames(named('Book 01 fashion.mp3', 'Book 02 the eye.mp3'))).toEqual(['Fashion', 'The eye']);
    expect(partNames(named('Book-Part01.mp3', 'Book-Part02.mp3'))).toEqual(['Part 1', 'Part 2']);
  });
});
