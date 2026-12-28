import { expect, it } from 'vitest';
import { inWords, numbersInWords } from './numbers';

it('counts', () => {
  expect([0, 13, 40, 99, 100, 101, 1250, 25000, 2500000, 1000000001].map(inWords)).toEqual([
    'zero', 'thirteen', 'forty', 'ninety-nine', 'one hundred', 'one hundred and one', 'one thousand two hundred and fifty', 'twenty-five thousand', 'two million five hundred thousand', 'one billion and one',
  ]); // prettier-ignore
});

it.each([
  ['He came in 1776 and stayed until 1815.', 'He came in seventeen seventy-six and stayed until eighteen fifteen.'],
  ['After 1066, 1500 men.', 'After ten sixty-six, fifteen hundred men.'],
  ['From 1905, 1900, 2000, 2005 to 2026.', 'From nineteen oh five, nineteen hundred, two thousand, two thousand and five to twenty twenty-six.'],
  ['He paid £3,500 for 12 lamps, then $2,000,000, £1 and £2.50.', 'He paid three thousand five hundred pounds for twelve lamps, then two million dollars, one pound and two pounds fifty.'],
  ['It cost £2.5 million, for 10,000,000 people.', 'It cost two point five million pounds, for ten million people.'],
  ['About 3.5 miles, 50% at least, and 5° colder.', 'About three point five miles, fifty% at least, and five° colder.'],
  ['At 7.30 pm, or 9.05 am, or 10:15.', 'At seven thirty pm, or nine oh five am, or 10:15.'],
])('says %s', (written, words) => {
  expect(numbersInWords(written)).toBe(words);
});

it('leaves what it can’t say better', () => {
  for (const same of ['On the 4th of July.', 'In the 1920s.', 'Room 007.', 'A 1/2 share.', 'Call 5550123456.', 'The A4 and the 7b.']) expect(numbersInWords(same)).toBe(same);
});
