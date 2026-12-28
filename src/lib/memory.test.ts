import { describe, expect, it } from 'vitest';
import { modest } from './memory';

/** A browser that will put by no more than so many pages. */
function browser(most: number) {
  const asked: number[] = [];
  class Memory {
    constructor(what: { maximum: number }) {
      asked.push(what.maximum);
      if (what.maximum > most) throw new RangeError('Out of memory');
      Object.assign(this, what);
    }
  }
  return { asked, Memory: modest(Memory as unknown as typeof WebAssembly.Memory) };
}

describe('memory for the narrator', () => {
  it('asks once where the browser agrees', () => {
    const { asked, Memory } = browser(65_536);
    expect(new Memory({ initial: 256, maximum: 65_536, shared: true })).toMatchObject({ initial: 256, maximum: 65_536, shared: true });
    expect(asked).toEqual([65_536]);
  });
  it('asks for less until it is given some, and gives up in the end', () => {
    const { asked, Memory } = browser(20_000);
    expect(new Memory({ initial: 256, maximum: 65_536 })).toMatchObject({ maximum: 16_384 });
    expect(asked).toEqual([65_536, 32_768, 16_384]);
    expect(() => new (browser(1).Memory)({ initial: 256, maximum: 65_536 })).toThrow('Out of memory');
  });
});
