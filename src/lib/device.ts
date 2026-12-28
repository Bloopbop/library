/** What to call the thing this is running on. An iPad says it's a Mac, but only one of them has a touchscreen. */
export function deviceName({ userAgent, maxTouchPoints }: Pick<Navigator, 'userAgent' | 'maxTouchPoints'>): 'phone' | 'iPad' | 'Mac' {
  if (!/iPad|Macintosh/.test(userAgent)) return 'phone';
  return /iPad/.test(userAgent) || maxTouchPoints > 1 ? 'iPad' : 'Mac';
}

export const device = deviceName(navigator);
