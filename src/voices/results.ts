import { describe, describeHidden, type Run } from './run';

/** What each voice did, by "Engine, voice". Kept on this phone, in case it closes the page part way. */
export interface Results {
  voices: Record<string, { sample?: Run; screenOff?: Run; error?: string }>;
  /** The voice being tested with the screen off. Still here when the page opens again: the phone closed it. */
  testing?: string;
}

const KEY = 'library-voice-test';

export function savedResults(): Results {
  let results: Results = { voices: {} };
  try {
    results = { ...results, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Results>) };
  } catch {
    // Unreadable: start again.
  }
  const { testing, voices } = results;
  if (testing) voices[testing] = { ...voices[testing], error: 'Screen off: the phone closed the page before the test ended.' };
  return { voices };
}

export function saveResults(results: Results): void {
  localStorage.setItem(KEY, JSON.stringify(results));
}

export function forgetResults(): void {
  localStorage.removeItem(KEY);
}

/** The results as text for Claude, with what tells one phone's speed from another's. */
export function forClaude({ voices }: Results): string {
  const { userAgent, hardwareConcurrency, deviceMemory } = navigator as Navigator & { deviceMemory?: number };
  const lines = [`Library voice test`, `${userAgent}; ${hardwareConcurrency} cores${deviceMemory ? `, ${deviceMemory} GB or more` : ''}`];
  for (const [name, { sample, screenOff, error }] of Object.entries(voices)) {
    if (!sample && !screenOff && !error) continue; // Stopped before it said anything.
    lines.push('', name);
    if (sample) lines.push(`- ${describe(sample)}`);
    if (screenOff) lines.push(`- Screen off: ${describeHidden(screenOff)} ${describe(screenOff)}`);
    if (error) lines.push(`- ${error}`);
  }
  return lines.join('\n');
}
