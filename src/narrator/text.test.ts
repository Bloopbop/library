import { describe, expect, it } from 'vitest';
import { divide, said } from './text';

const parts = (paragraph: string) => divide(paragraph).map(({ from, to }) => paragraph.slice(from, to));

describe('dividing a paragraph', () => {
  it('reads a sentence at a time, whatever the line breaks', () => {
    expect(parts(' She read on. “Is it\nlate?” he asked.  It was. ')).toEqual(['She read on.', '“Is it\nlate?”', 'he asked.', 'It was.']);
  });

  it('says what follows each', () => {
    expect(divide('One. Two.').map((s) => s.ends)).toEqual(['sentence', 'paragraph']);
    expect(divide('“Is it late?” he asked. It was.').map((s) => s.ends)).toEqual(['phrase', 'sentence', 'paragraph']);
  });

  it('is not stopped by shortened words and initials', () => {
    for (const whole of ['Mr. Tolkien met Dr. Ames.', 'It was J. R. R. Tolkien.', 'See No. 7 for that.', 'It is in Vol. II, pp. 12–15.', 'He lived at St. Ives.', 'Lamps, e.g. Tall ones, were lit.']) expect(parts(whole)).toEqual([whole]);
    expect(parts('No. He would not.')).toEqual(['No.', 'He would not.']);
    expect(parts('He sold lamps, etc. Then he left Dupont & Co. for good.')).toEqual(['He sold lamps, etc.', 'Then he left Dupont & Co. for good.']);
    expect(parts('It was I. Then he left.')).toEqual(['It was I.', 'Then he left.']);
  });

  it('breathes in a long sentence, at its strongest pause', () => {
    const [clause, tail] = ['the lamp was lit early and the street stayed quiet, so she read on', 'by the window until the page turned itself and the clock had struck, and then she slept until the morning came.'];
    const found = divide(`When evening came, ${clause}; ${tail}`);
    expect(found.map((s) => s.ends)).toEqual(['phrase', 'paragraph']);
    expect(parts(`When evening came, ${clause}; ${tail}`)).toEqual([`When evening came, ${clause};`, tail]);
  });

  it('never cuts a word, or leaves out any', () => {
    const long = `${'lampposts gleamed '.repeat(40)}and went out.`;
    expect(parts(long).join(' ')).toBe(long);
    expect(Math.max(...parts(long).map((p) => p.length))).toBeLessThanOrEqual(180);
  });

  it('leaves out ornaments', () => {
    expect(divide('* * *')).toEqual([]);
    expect(divide(' ')).toEqual([]);
  });
});

describe('what is said', () => {
  it('is what is written, without the page’s hyphens and line breaks', () => {
    expect(said(' The ob\u00adser\u00advatory\n was dark. ')).toBe('The observatory was dark.');
  });

  it('doesn’t spell out a heading in capitals', () => {
    expect(said('THE EVE OF THE WAR')).toBe('The Eve Of The War');
    expect(said('CHAPTER XIV')).toBe('Chapter fourteen');
    expect(said('XII.')).toBe('twelve.');
    expect(said('Chapter IV. The Lamp')).toBe('Chapter four. The Lamp');
    expect(said('I')).toBe('one');
  });

  it('leaves other capitals as they are', () => {
    expect(said('I saw Henry VIII on the BBC.')).toBe('I saw Henry VIII on the BBC.');
  });

  it('has no full stop inside a sentence', () => {
    expect(said('Capt. Ames met Mr. Bell at St. Ives, etc. and left.')).toBe('Captain Ames met Mr. Bell at Saint Ives, et cetera and left.');
    expect(said('See No. 7.')).toBe('See number seven.');
  });

  it('puts in words what the voice gets wrong', () => {
    expect(said('It cost $2,000,000, or 10,000,000 miles.')).toBe('It cost two million dollars, or ten million miles.');
    expect(said('At 7.30 p.m. he left the U.S. for good, e.g. for St. Ives.')).toBe('At seven thirty pm he left the U S for good, for example for Saint Ives.');
    expect(said('It was 50% full, 5° colder and 20 °C.')).toBe('It was fifty per cent full, five degrees colder and twenty degrees Celsius.');
    expect(said('Dupont & Co., of Ames Bros. fame, sold lamps, etc.')).toBe('Dupont and Company, of Ames Brothers fame, sold lamps, et cetera.');
    expect(said('It was J. R. R. Tolkien.')).toBe('It was J. R. R. Tolkien.');
    expect(said('In pp. 12–15 of Vol. II.')).toBe('In pages twelve to fifteen of volume two.');
    expect(parts('“No. I won’t.”').map(said)).toEqual(['“No.', 'I won’t.”']);
    expect(said('He saw M. Swann with Edward M. Forster and M. R. James.')).toBe('He saw Monsieur Swann with Edward M. Forster and M. R. James.');
  });
});
