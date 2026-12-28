import { describe, expect, it } from 'vitest';
import { asText, BANDS, picture, piecesIn, RATE } from './hearing';

/** A model that knows four pieces, the last meaning "nothing more", and says how many moments to move on, from 0 to 4. */
function script(answers: [piece: number, on: number][]) {
  const asked: [number, number][] = [];
  let taken = 0;
  const ask = (moment: number, last: number) => {
    const [piece, on] = answers[asked.length] ?? [3, 1];
    asked.push([moment, last]);
    const scores = new Float32Array(4 + 5);
    scores[piece] = scores[4 + on] = 1;
    return Promise.resolve({ scores, take: () => void taken++ });
  };
  return { ask, asked, taken: () => taken };
}

describe('writing down speech', () => {
  it('takes several pieces from one moment, skips moments, and goes on only from what was said', async () => {
    const model = script([[0, 0], [1, 2], [3, 1], [2, 4]]);
    expect(await piecesIn(8, 4, model.ask)).toEqual([0, 1, 2]);
    expect(model.asked).toEqual([[0, 3], [0, 0], [2, 1], [3, 1], [7, 2]]);
    expect(model.taken()).toBe(3);
  });

  it('never stays at one moment for good', async () => {
    const stuck = script(Array<[number, number]>(1000).fill([1, 0]));
    expect(await piecesIn(2, 4, stuck.ask)).toHaveLength(20);
    const silent = script(Array<[number, number]>(1000).fill([3, 0]));
    expect(await piecesIn(3, 4, silent.ask)).toEqual([]);
  });

  it('makes words of the pieces, starting with a capital', () => {
    expect(asText(['▁my', '▁l', 'or', 'd', ',', '▁said', '▁mister', '▁T', 'ulk', 'ing', 'horn', '.'])).toBe('My lord, said Mr. Tulkinghorn.');
    expect(asText(['▁the', '▁mister', '▁of', '▁it'])).toBe('The mister of it');
    expect(asText([])).toBe('');
  });

  it('pictures a second of sound as a hundred steps, each band even in level', () => {
    const hum = Float32Array.from({ length: RATE }, (_, i) => Math.sin((2 * Math.PI * (300 + (i / RATE) * 900) * i) / RATE));
    const { data, steps } = picture(hum);
    expect(steps).toBeGreaterThanOrEqual(100);
    expect(steps).toBeLessThanOrEqual(101);
    expect(data).toHaveLength(BANDS * steps);
    const band = data.slice(10 * steps, 11 * steps);
    expect(Math.abs(band.reduce((a, b) => a + b, 0) / steps)).toBeLessThan(0.05);
    expect(data.every(Number.isFinite)).toBe(true);
  });
});
