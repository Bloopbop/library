import { expect, it, vi } from 'vitest';
import { oneSound } from './one-sound';

it('stops what was playing when something else starts, but not itself', () => {
  const [narrator, audiobook] = [vi.fn(), vi.fn()];
  oneSound(narrator);
  oneSound(audiobook);
  expect(narrator).toHaveBeenCalledTimes(1);
  oneSound(audiobook);
  expect(audiobook).not.toHaveBeenCalled();
  oneSound(narrator);
  expect(audiobook).toHaveBeenCalledTimes(1);
});
