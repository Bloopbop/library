import { expect, it } from 'vitest';
import { deviceName } from './device';

it('knows an iPad from a Mac, whichever it says it is', () => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15';
  expect(deviceName({ userAgent: mac, maxTouchPoints: 0 })).toBe('Mac');
  expect(deviceName({ userAgent: mac, maxTouchPoints: 5 })).toBe('iPad');
  expect(deviceName({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_7 like Mac OS X) AppleWebKit/605.1.15', maxTouchPoints: 5 })).toBe('iPad');
  expect(deviceName({ userAgent: 'Mozilla/5.0 (Linux; Android 10; K) Chrome/148.0.0.0 Mobile', maxTouchPoints: 5 })).toBe('phone');
});
