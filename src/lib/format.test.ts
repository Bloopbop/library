import { describe, expect, it } from 'vitest';
import { clock, dismissalTitle, lasting, megabytes } from './format';

describe('a passed book the vault names nowhere else', () => {
  it('reads as words in title case, not as a file name', () => {
    expect(dismissalTitle({ slug: 'the-great-gatsby-f-scott-fitzgerald', date: '', reason: '' })).toBe('The Great Gatsby F Scott Fitzgerald');
    expect(dismissalTitle({ slug: 'the-mill-on-the-floss-george-eliot', date: '', reason: '' })).toBe('The Mill on the Floss George Eliot');
  });
});

it('says how long and how large an audiobook is', () => {
  expect([clock(0), clock(249.9), clock(3600), clock(7805)]).toEqual(['0:00', '4:09', '1:00:00', '2:10:05']);
  expect([lasting(12), lasting(600), lasting(34_800)]).toEqual(['12 s', '10 min', '9 h 40 min']);
  expect([megabytes(136_490_423), megabytes(1_240_000_000)]).toEqual(['136.5 MB', '1.2 GB']);
});
