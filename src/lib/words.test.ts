import { describe, expect, it } from 'vitest';
import { marksAround, wordAt } from './words';

const word = (text: string, at: number) => text.slice(...wordAt(text, at));

describe('words under a finger', () => {
  it('finds the whole word from anywhere in it', () => {
    for (const at of [4, 6, 8]) expect(word('The lamp went out', at)).toBe('lamp');
    expect(word('The lamp', 8)).toBe('lamp');
  });
  it('keeps apostrophes, hyphens and accents in a word', () => {
    expect(word("She couldn't", 6)).toBe("couldn't");
    expect(word('the half-lit café', 6)).toBe('half-lit');
    expect(word('the café.', 5)).toBe('café');
  });
  it('finds nothing between words', () => {
    expect(word('one — two', 4)).toBe('');
    expect(word('', 0)).toBe('');
  });
  it('takes in the marks that belong with a sentence, and no others', () => {
    expect(marksAround('said, “', '.” Then')).toEqual([1, 2]);
    expect(marksAround('“', ',” she said')).toEqual([1, 2]);
    expect(marksAround('and ', ', but')).toEqual([0, 0]);
    expect(marksAround('', '?')).toEqual([0, 1]);
  });
});
