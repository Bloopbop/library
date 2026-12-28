import { describe, expect, it } from 'vitest';
import { levelFor, pace } from './sound';

const tone = (size: number, count: number) => Float32Array.from({ length: count }, (_, i) => (i % 2 ? size : -size));

describe('sound', () => {
  it('brings quiet and loud voices to the same level', () => {
    expect(0.02 * levelFor({ samples: tone(0.02, 1000), rate: 1000 })).toBeCloseTo(0.1);
    expect(0.5 * levelFor({ samples: tone(0.5, 1000), rate: 1000 })).toBeCloseTo(0.1);
  });

  it('never turns a voice up so far that its loudest moment breaks up', () => {
    const samples = new Float32Array([...tone(0.02, 1000), 0.9]);
    expect(0.9 * levelFor({ samples, rate: 1000 })).toBeLessThan(1);
  });

  it('leaves silence alone', () => {
    expect(levelFor({ samples: new Float32Array(10), rate: 1000 })).toBe(1);
  });

  it('swaps the silence round the words for a pause of its own', () => {
    const samples = new Float32Array([...new Float32Array(500), ...tone(0.5, 1000), ...new Float32Array(900)]);
    expect(pace({ samples, rate: 1000 }, 0.35).samples).toHaveLength(60 + 1000 + 60 + 350);
  });
});
