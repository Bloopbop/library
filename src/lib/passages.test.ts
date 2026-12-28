import { describe, expect, it } from 'vitest';
import { noteText, parseNote } from './notes';
import { forClaude, passageNote, tidy, whereIn } from './passages';

const passage = { text: 'First words.\n\nSecond words.', thought: ' Mine. ', chapter: 'In Fashion', fraction: 0.124 };
const book = { title: 'Bleak House', author: 'Charles Dickens', finished: false };

describe('passages', () => {
  it('tidies a selection into paragraphs', () => {
    expect(tidy('  First\u00a0 words\n\n\n Sec\u00adond\twords. \n')).toBe('First words\n\nSecond words.');
    expect(tidy(' \n ')).toBe('');
  });

  it('says where they are', () => {
    expect(whereIn(passage)).toBe('In Fashion, 12% in');
    expect(whereIn({ chapter: '', fraction: 1 })).toBe('100% in');
  });

  it('go to the vault as a quotation, then the thought, and read back whole', () => {
    expect(passageNote(passage)).toBe('> First words.\n>\n> Second words.\n\nMine.');
    expect(passageNote({ ...passage, thought: '' })).toBe('> First words.\n>\n> Second words.');
    const note = {
      action: 'note' as const, title: 'Bleak House', author: 'Charles Dickens', slug: 'bleak-house-charles-dickens',
      progress: whereIn({ ...passage, chapter: 'IV: "Telescopic"' }), sent: '2026-12-28T09:00:00-05:00', body: passageNote({ ...passage, text: '---\ntype: other' }),
    };
    expect(parseNote(noteText(note))).toEqual(note);
  });

  it('are copied for Claude with the book, the place and a request not to spoil it', () => {
    expect(forClaude({ ...passage, where: whereIn(passage) }, book)).toBe(
      "From Bleak House by Charles Dickens (In Fashion, 12% in):\n\n> First words.\n>\n> Second words.\n\nMine.\n\nI'm still reading it. Please don't give away anything beyond this point.",
    );
    expect(forClaude({ ...passage, thought: '', where: whereIn(passage) }, { ...book, finished: true })).toBe('From Bleak House by Charles Dickens (In Fashion, 12% in):\n\n> First words.\n>\n> Second words.');
  });
});
