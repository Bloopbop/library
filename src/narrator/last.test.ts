import { beforeEach, describe as group, expect, it, vi } from 'vitest';
import { describe, forClaude, lastListened, REACHED_END, record, STOPPED, type Listened } from './last';

const listened = (more: Partial<Listened>): Listened => ({ at: '2026-12-28T20:00:00Z', voice: 'peter_yearsley', speed: 1, startsAfter: 6, lasts: 220, madeIn: 100, lastsOff: 0, madeInOff: 0, waited: 0, off: [], ...more });

group('how the last listening went', () => {
  it('says how fast speech was made, and how long the first words took', () => {
    expect(describe(listened({ ended: STOPPED }))).toEqual(["Speech was made 2.2 times as fast as it's spoken.", 'The first words took 6 s.']);
  });

  it('tells a voice that stopped with the screen off from one that read on', () => {
    const lines = describe(listened({ lastsOff: 90, madeInOff: 100, waited: 12, off: [{ for: 190, read: 189, paused: false }, { for: 120, read: 24, paused: false }, { for: 60, read: 20, paused: true }], ended: REACHED_END }));
    expect(lines).toEqual([
      "Speech was made 2.2 times as fast as it's spoken, and 0.9 times with the screen off.",
      'The first words took 6 s, and there were 12 s of waiting after that.',
      'With the screen off for 3 min 10 s, it read for 3 min 9 s.',
      'With the screen off for 2 min 0 s, it read for 24 s, then stopped.',
      'With the screen off for 1 min 0 s, it read for 20 s, with a pause.',
    ]);
  });

  it('says why it ended, if it wasn’t stopped', () => {
    expect(describe(listened({ ended: 'The download stopped early. Try again.' })).at(-1)).toBe('It ended with an error: The download stopped early. Try again.');
    expect(describe(listened({ offNow: true })).at(-1)).toBe('The phone closed Library while the screen was off.');
  });
});

group('what is kept', () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value) });
    vi.stubGlobal('__APP_VERSION__', 'test');
    const log = record('peter_yearsley', 1);
    log.made(220, 100);
    log.end(STOPPED, 200);
  });

  it('is the last listening', () => {
    expect(forClaude(lastListened()!)).toContain("2.2 times as fast as it's spoken");
  });

  it('isn’t replaced by one stopped before the first words', () => {
    record('caro_davy', 1).end(STOPPED, 0);
    expect(lastListened()).toMatchObject({ voice: 'peter_yearsley', lasts: 220 });
  });

  it('is replaced by one that failed before the first words, or was closed by the phone', () => {
    record('caro_davy', 1).end('The download stopped early. Try again.', 0);
    expect(lastListened()).toMatchObject({ voice: 'caro_davy' });
    record('bill_boerst', 1).screen(true, 0);
    expect(lastListened()).toMatchObject({ voice: 'bill_boerst', offNow: true });
  });
});
