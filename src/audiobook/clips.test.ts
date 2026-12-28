import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { noteText, parseNote } from '../lib/notes';
import { audiobooks, sounds } from '../lib/store';
import { clipAt, clipNote, HEARD, removeClip, removeSound, saveClip, whereHeard } from './clips';
import type { Audiobook } from './types';

const book: Audiobook = {
  slug: 'bleak-house-charles-dickens',
  name: 'Bleak House',
  tracks: [{ id: 'one', seconds: 100 }, { id: 'two', seconds: 50 }],
  chapters: [{ title: 'In Chancery', at: 0 }, { title: 'In Fashion', at: 60 }],
  seconds: 150,
  bytes: 3,
  at: 80,
  clips: [],
};

describe('the last 30 seconds', () => {
  it('end where the button was tapped, and are named for where they start', () => {
    expect(clipAt(book, 80)).toMatchObject({ from: 50, to: 80, chapter: 'In Chancery', text: '', thought: '' });
    expect(clipAt(book, 95)).toMatchObject({ from: 65, to: 95, chapter: 'In Fashion' });
    expect(clipAt(book, 12)).toMatchObject({ from: 0, to: 12 });
  });

  it('stay within one sound, as a clip is cut from one', () => {
    expect(clipAt(book, 118)).toMatchObject({ from: 100, to: 118 });
    expect(clipAt(book, 110)).toMatchObject({ from: 80, to: 100 });
    expect(clipAt(book, 100)).toMatchObject({ from: 70, to: 100 });
  });

  it('go to the vault as an ordinary note that owns up to being heard', () => {
    const clip = { ...clipAt(book, 80), text: 'Fog everywhere.', thought: ' Mine. ' };
    expect(clipNote(clip)).toBe(`> Fog everywhere.\n\n${HEARD}\n\nMine.`);
    expect(clipNote({ text: 'Fog.', thought: '' })).toBe(`> Fog.\n\n${HEARD}`);
    expect(clipNote({ text: '', thought: 'Only mine.' })).toBe('Only mine.');
    expect(whereHeard({ chapter: 'In Fashion', from: 7805 })).toBe('In Fashion, 2:10:05 into the audiobook');
    expect(whereHeard({ chapter: '', from: 5 })).toBe('0:05 into the audiobook');
    const note = { action: 'note' as const, title: 'Bleak House', author: 'Charles Dickens', slug: book.slug, progress: whereHeard(clip), sent: '2026-12-28T09:00:00-05:00', body: clipNote(clip) };
    expect(parseNote(noteText(note))).toEqual(note);
  });
});

it('keeps the place and the clips when the sound is removed, and a clip only until it is', async () => {
  const sound = new Blob(['abc'], { type: 'audio/mpeg' });
  await audiobooks.add(book, new Map([['one', sound], ['two', sound]]));
  const clip = { ...clipAt(book, 80), text: 'Fog.' };
  await Promise.all([saveClip(book.slug, clip, sound), audiobooks.change(book.slug, (b) => ({ ...b, at: 90 }))]);
  await removeSound(book.slug);
  expect(await audiobooks.get(book.slug)).toEqual({ ...book, tracks: [], bytes: 0, at: 90, clips: [clip] });
  expect(await Promise.all(['one', 'two'].map(sounds.get))).toEqual([undefined, undefined]);
  expect(await sounds.get(clip.id)).toBeDefined();
  await removeClip(book.slug, clip.id);
  expect((await audiobooks.get(book.slug))?.clips).toEqual([]);
  expect(await sounds.get(clip.id)).toBeUndefined();
  expect(await audiobooks.change('not-there', (b) => b)).toBeUndefined();
});
