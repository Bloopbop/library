import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { describe as inWords, describeHidden, perform, type Part } from './run';
import { prepare } from './supertonic';

const wait = (seconds: number) => new Promise<void>((resolve) => setTimeout(resolve, seconds * 1000));
const page = Object.assign(new EventTarget(), { hidden: false });
const hide = (hidden: boolean) => {
  page.hidden = hidden;
  page.dispatchEvent(new Event('visibilitychange'));
};
/** A voice that makes one part at a time, each `madeIn` seconds of work for `lasts` seconds of speech. */
function voice(count: number, madeIn: number, lasts: number): Part[] {
  let queue = Promise.resolve();
  return Array.from({ length: count }, () => ({
    ready: () => (queue = queue.then(() => wait(madeIn))).then(() => ({ lasts, madeIn })),
    play: (started) => (started(), wait(lasts)),
  }));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('document', page);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  page.hidden = false;
});

describe('perform', () => {
  it('has no silences when the voice keeps up', async () => {
    const running = perform(voice(5, 2, 10), new AbortController().signal);
    await vi.runAllTimersAsync();
    const run = await running;
    expect(run).toMatchObject({ startsAfter: 2, lasts: 50, madeIn: 10, silence: 0, played: 5, parts: 5 });
    expect(inWords(run)).toBe("First words after 2.0 s. Made 5.0 times as fast as it's spoken.");
  });

  it('reports the silences of a voice that is too slow', async () => {
    const running = perform(voice(3, 15, 10), new AbortController().signal);
    await vi.runAllTimersAsync();
    expect(inWords(await running)).toBe('First words after 15.0 s. Too slow: 1.5 s to make each second of speech. Longest silence 5.0 s.');
  });

  it('counts what played with the screen off', async () => {
    const running = perform(voice(6, 1, 10), new AbortController().signal);
    await vi.advanceTimersByTimeAsync(5000);
    hide(true);
    await vi.advanceTimersByTimeAsync(40_000);
    hide(false);
    await vi.runAllTimersAsync();
    expect(describeHidden(await running)).toBe('The screen was off for 40.0 s. 4 of 6 parts played in that time. No breaks.');
  });

  it('stops when told to', async () => {
    const stop = new AbortController();
    const running = perform(voice(5, 1, 10), stop.signal);
    await vi.advanceTimersByTimeAsync(12_000);
    stop.abort();
    await vi.runAllTimersAsync();
    expect((await running).played).toBe(1);
  });
});

describe('prepare', () => {
  it('gives Supertonic plain punctuation and an ending', () => {
    expect(prepare('“A million to one,” he said—twice')).toBe('<en>"A million to one," he said-twice.</en>');
  });
});
