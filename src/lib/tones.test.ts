import { describe, expect, it } from 'vitest';
import { half, monthName, shortDate } from './format';
import { initial, spineSize, surname, tone } from './tones';

describe('spine tones', () => {
  it('pick a family from the vault colour and a shade from the slug, the same every time', () => {
    expect(tone('roadside-picnic-arkady-boris-strugatsky', '#1D9E75')).toBe('spine-spec-3');
    expect(tone('obstetrix-naomi-kritzer', '#1d9e75')).toBe('spine-spec-1');
    expect(tone('kafka-on-the-shore-haruki-murakami', '#534AB7')).toMatch(/^spine-lit-[1-4]$/);
    expect(tone('a-new-scan', '')).toMatch(/^spine-other-[12]$/);
    expect(tone('odd', '#123456')).toMatch(/^spine-other-[12]$/);
  });

  it('size spines by page count, within the shelf', () => {
    expect(spineSize(104, 'x').w).toBe(31);
    expect(spineSize(925, 'x').w).toBe(48);
    expect(spineSize(null, 'x').w).toBe(38);
    const { h } = spineSize(300, 'x');
    expect(h).toBeGreaterThanOrEqual(168);
    expect(h).toBeLessThanOrEqual(216);
    expect(spineSize(700, 'x').h).toBeGreaterThan(spineSize(300, 'x').h - 49);
  });

  it('name the book on its cover and spine', () => {
    expect(initial('The King in Yellow')).toBe('K');
    expect(initial('a Short Stay in Hell')).toBe('S');
    expect(surname('Arkady & Boris Strugatsky')).toBe('Strugatsky');
    expect(surname('James Blish & Norman L. Knight')).toBe('Blish');
    expect(surname('Hubert Selby Jr.')).toBe('Selby');
    expect(surname('qntm')).toBe('qntm');
  });
});

describe('dates and ratings', () => {
  const now = new Date(2026, 11, 5);
  it('write dates month first, with the year only when it is not this year', () => {
    expect(shortDate('2026-11-11', now)).toBe('Nov 11');
    expect(shortDate('2025-03-02', now)).toBe('Mar 2, 2025');
    expect(shortDate('2017', now)).toBe('2017');
    expect(monthName('2026-08-04', now)).toBe('August');
    expect(monthName('2025-06-07', now)).toBe('June 2025');
  });

  it('write halves as ½', () => {
    expect(half(8.5)).toBe('8½');
    expect(half(8)).toBe('8');
    expect(half(null)).toBe('');
  });
});
