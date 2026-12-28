import { device } from '../lib/device';
import { voiceOf } from './voices';

/**
 * How the last listening went. Only the phone can show whether the narrator is
 * fast enough and carries on with the screen off, so this is kept as it goes,
 * even if Android closes the app part way.
 */
export interface Listened {
  at: string;
  voice: string;
  speed: number;
  /** Seconds until the first words. */
  startsAfter: number;
  /** Seconds of speech made, and how long making them took, with the screen on and off. */
  lasts: number;
  madeIn: number;
  lastsOff: number;
  madeInOff: number;
  /** Seconds of quiet while the next words were made, after the first. */
  waited: number;
  /** Each time the screen was off, or another app was open: for how long, how much was read, and whether it was paused. */
  off: { for: number; read: number; paused: boolean }[];
  /** The screen is off, or was when the phone closed the app. */
  offNow?: boolean;
  ended?: string;
}

const KEY = 'library-narrator-last';
/** Ways to end that aren't a fault. */
export const STOPPED = 'you stopped it';
export const REACHED_END = 'it reached the end';

export function lastListened(): Listened | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Listened | null;
  } catch {
    return null; // Unreadable.
  }
}

export function forgetListened(): void {
  localStorage.removeItem(KEY);
}

export type Log = ReturnType<typeof record>;

/** Keeps a record of a listening from now on. `at` is always where the sound has got to, in seconds. */
export function record(voice: string, speed: number) {
  // The clock on the wall: others stop while the phone sleeps.
  const tapped = Date.now();
  const it: Listened = { at: new Date(tapped).toISOString(), voice, speed, startsAfter: 0, lasts: 0, madeIn: 0, lastsOff: 0, madeInOff: 0, waited: 0, off: [] };
  let hidden: { since: number; at: number } | null = null;
  let last = 0;
  let keptAt = 0;
  const keep = () => {
    // One stopped before it had made a word says nothing: the one before it stays.
    const failed = !!it.ended && it.ended !== STOPPED;
    if (!it.madeIn && !it.madeInOff && !it.offNow && !failed) return;
    keptAt = Date.now();
    localStorage.setItem(KEY, JSON.stringify(it));
  };
  const measure = (at: number) => {
    const now = it.off.at(-1);
    if (!hidden || !now) return;
    now.for = (Date.now() - hidden.since) / 1000;
    now.read = Math.max(now.read, (at - hidden.at) / it.speed);
  };
  return {
    change(to: { voice?: string; speed?: number }) {
      Object.assign(it, to);
      keep();
    },
    /** A line was made: how long it lasts, and took. */
    made(lasts: number, seconds: number) {
      it[hidden ? 'lastsOff' : 'lasts'] += lasts;
      it[hidden ? 'madeInOff' : 'madeIn'] += seconds;
      keep();
    },
    /** Where the sound has got to, and whether that's words or quiet. */
    heard(at: number, words: boolean, paused: boolean) {
      if (words) it.startsAfter ||= (Date.now() - tapped) / 1000;
      else if (it.startsAfter && !paused) it.waited += Math.max(0, at - last) / it.speed;
      last = at;
      measure(at);
      if (hidden && paused) it.off.at(-1)!.paused = true;
      if (hidden && Date.now() - keptAt > 5000) keep();
    },
    /** The screen went off, or came back on. */
    screen(off: boolean, at: number) {
      if (off === !!hidden) return;
      measure(at);
      hidden = off ? { since: Date.now(), at } : null;
      if (off) it.off.push({ for: 0, read: 0, paused: false });
      it.offNow = off;
      keep();
    },
    end(why: string, at: number) {
      measure(at);
      it.ended = why;
      delete it.offNow;
      keep();
    },
  };
}

const time = (seconds: number) => (seconds < 60 ? `${Math.round(seconds)} s` : `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`);
const times = (lasts: number, madeIn: number) => `${(lasts / madeIn).toFixed(1)} times`;

/** In words, for Settings and for Claude. */
export function describe(it: Listened): string[] {
  const lines: string[] = [];
  if (it.madeIn) lines.push(`Speech was made ${times(it.lasts, it.madeIn)} as fast as it's spoken${it.madeInOff ? `, and ${times(it.lastsOff, it.madeInOff)} with the screen off` : ''}.`);
  else if (it.madeInOff) lines.push(`With the screen off, speech was made ${times(it.lastsOff, it.madeInOff)} as fast as it's spoken.`);
  if (it.startsAfter) lines.push(`The first words took ${time(it.startsAfter)}${it.waited >= 1 ? `, and there were ${time(it.waited)} of waiting after that` : ''}.`);
  for (const off of it.off) {
    if (off.for < 5) continue;
    const stopped = !off.paused && off.read < off.for * 0.9 - 3;
    lines.push(`With the screen off for ${time(off.for)}, it read for ${time(off.read)}${off.paused ? ', with a pause' : stopped ? ', then stopped' : ''}.`);
  }
  if (it.offNow) lines.push(`The ${device} closed Library while the screen was off.`);
  else if (it.ended && it.ended !== STOPPED && it.ended !== REACHED_END) lines.push(`It ended with an error: ${it.ended}`);
  return lines;
}

/** The same, with what tells one phone from another. */
export function forClaude(it: Listened): string {
  const { userAgent, hardwareConcurrency, deviceMemory } = navigator as Navigator & { deviceMemory?: number };
  return [
    `Library's narrator, ${__APP_VERSION__}, ${it.at.slice(0, 16)}: ${voiceOf(it.voice).name} at ${it.speed}×`,
    `${userAgent}; ${hardwareConcurrency} cores${deviceMemory ? `, ${deviceMemory} GB or more` : ''}`,
    ...describe(it).map((line) => `- ${line}`),
  ].join('\n');
}
