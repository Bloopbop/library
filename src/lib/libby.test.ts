import { describe, expect, it } from 'vitest';
import { libbyNote, marksText, newSince, parseLibby } from './libby';

// Made up, in the shape Libby exports.
const exported = {
  version: 1,
  readingJourney: { cover: { format: 'ebook' }, title: { text: 'Bleak  House', url: 'https://share.libbyapp.com/title/1', titleId: '1' }, author: 'Charles Dickens', publisher: 'Penguin', isbn: '9780141439723', percent: 0.52 },
  highlights: [
    { timestamp: 3000, chapter: 'Chapter   2: In Fashion', color: '#ffb', quote: 'My Lady Dedlock\nhas returned.', percent: 0.05, note: ' So bored. ' },
    { timestamp: 1000, chapter: 'Chapter 1', quote: 'Fog everywhere.', percent: 0.01 },
  ],
  bookmarks: [{ timestamp: 2000, chapter: 'Chapter 1', percent: 0.02 }, { timestamp: 4000, chapter: '', percent: 0.3, note: 'Come back to this' }],
  circulation: [{ timestamp: 500, activity: 'Borrowed', library: { key: 'anytown' } }],
};

describe("Libby's export", () => {
  const found = parseLibby(JSON.stringify(exported))!;

  it('is read in the order of the book, without bare bookmarks or where it was borrowed', () => {
    expect(found).toEqual({
      title: 'Bleak House', author: 'Charles Dickens', isbn: '9780141439723', fraction: 0.52,
      marks: [
        { at: 1000, chapter: 'Chapter 1', fraction: 0.01, text: 'Fog everywhere.', thought: '' },
        { at: 3000, chapter: 'Chapter 2: In Fashion', fraction: 0.05, text: 'My Lady Dedlock\n\nhas returned.', thought: 'So bored.' },
        { at: 4000, chapter: '', fraction: 0.3, text: '', thought: 'Come back to this' },
      ],
    });
  });

  it('becomes one note', () => {
    expect(libbyNote(found, found.marks)).toEqual({
      progress: '52% in',
      body: '(Highlights from Libby, 3 in all.)\n\nChapter 1, 1% in:\n\n> Fog everywhere.\n\nChapter 2: In Fashion, 5% in:\n\n> My Lady Dedlock\n>\n> has returned.\n\nSo bored.\n\n30% in:\n\nCome back to this',
    });
  });

  it('keeps a place in an audiobook, which has no words', () => {
    const heard = parseLibby(JSON.stringify({ readingJourney: { title: { text: 'Emma' }, cover: { format: 'audiobook' } }, highlights: [{ timestamp: 1, chapter: 'Track 4', percent: 0.4 }] }))!;
    expect(heard).toEqual({ title: 'Emma', author: '', marks: [{ at: 1, chapter: 'Track 4', fraction: 0.4, text: '', thought: '' }] });
    expect(marksText(heard.marks)).toBe('Track 4, 40% in:');
    expect(libbyNote(heard, heard.marks)).not.toHaveProperty('progress');
  });

  it('brings only what is new since last time', () => {
    expect(newSince(found.marks, 1000).map((m) => m.at)).toEqual([3000, 4000]);
    expect(newSince(found.marks)).toHaveLength(3);
  });

  it('is told from anything else', () => {
    for (const other of ['', 'Fog everywhere.', '<!DOCTYPE html>', 'Timestamp,Quote\n1,Fog', '{}', '[]', 'null', '{"readingJourney":{"title":"Emma"}}']) expect(parseLibby(other), other).toBeNull();
    expect(parseLibby('{"readingJourney":{"title":{"text":"Emma"}},"highlights":{"a":1},"bookmarks":[null,3]}')).toEqual({ title: 'Emma', author: '', marks: [] });
    expect(parseLibby('\ufeff' + JSON.stringify(exported))?.title).toBe('Bleak House');
  });
});
