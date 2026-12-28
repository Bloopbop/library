/** What happened when a voice read a passage: the page shows it, and the results sent to Claude quote it. */
export interface Run {
  /** Seconds from the tap to the first word. */
  startsAfter: number;
  /** Seconds of speech, and seconds the phone took to make it. Zero for the phone's own voices, which don't say. */
  lasts: number;
  madeIn: number;
  /** The longest silence between two parts, in seconds, beyond the pause meant to be there. */
  silence: number;
  /** Seconds with the screen off or another app in front, and how many parts finished playing in that time. */
  hidden: number;
  playedHidden: number;
  parts: number;
  played: number;
}

/** One part of a passage: plays it when asked, and says how long its speech lasted. */
export interface Part {
  /** Gets the part ready. Called ahead of time, once. */
  ready?(): Promise<{ lasts: number; madeIn: number }>;
  play(started: () => void): Promise<void>;
}

/**
 * Plays a passage part by part, making two parts ahead, as a narrator in the
 * app would: enough to cover a slow moment without draining the battery.
 */
export async function perform(parts: Part[], stop: AbortSignal, onstart: () => void = () => {}): Promise<Run> {
  const run: Run = { startsAfter: 0, lasts: 0, madeIn: 0, silence: 0, hidden: 0, playedHidden: 0, parts: parts.length, played: 0 };
  const tapped = performance.now();
  const made: Promise<{ lasts: number; madeIn: number } | undefined>[] = [];
  let hiddenSince = document.hidden ? tapped : null;
  const seen = () => {
    const now = performance.now();
    if (hiddenSince != null) run.hidden += (now - hiddenSince) / 1000;
    hiddenSince = document.hidden ? now : null;
  };
  document.addEventListener('visibilitychange', seen);
  let ended = 0;
  try {
    for (const [i, part] of parts.entries()) {
      for (let ahead = i; ahead <= Math.min(i + 2, parts.length - 1); ahead += 1) {
        made[ahead] ??= Promise.resolve(parts[ahead].ready?.());
        made[ahead].catch(() => {}); // Reported when its turn comes.
      }
      const speech = await made[i];
      if (stop.aborted) break;
      if (speech) {
        run.lasts += speech.lasts;
        run.madeIn += speech.madeIn;
      }
      await part.play(() => {
        const now = performance.now();
        if (i === 0) {
          run.startsAfter = (now - tapped) / 1000;
          onstart();
        } else run.silence = Math.max(run.silence, (now - ended) / 1000);
      });
      if (stop.aborted) break;
      ended = performance.now();
      run.played += 1;
      if (document.hidden) run.playedHidden += 1;
    }
  } finally {
    seen();
    document.removeEventListener('visibilitychange', seen);
  }
  return run;
}

const s = (seconds: number) => (seconds < 60 ? `${seconds.toFixed(1)} s` : `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`);

/** "First words after 2.1 s. Made 3.4 times as fast as it's spoken." */
export function describe(run: Run): string {
  const speed = run.madeIn ? run.lasts / run.madeIn : 0;
  const parts = [`First words after ${s(run.startsAfter)}.`];
  if (speed) parts.push(speed >= 1 ? `Made ${speed.toFixed(1)} times as fast as it's spoken.` : `Too slow: ${s(1 / speed)} to make each second of speech.`);
  if (run.silence > 0.5) parts.push(`Longest silence ${s(run.silence)}.`);
  return parts.join(' ');
}

/** What the test with the screen off showed. */
export function describeHidden(run: Run): string {
  if (run.hidden < 20) return 'The screen was off for less than 20 seconds, so this says little. Try again.';
  const all = run.played === run.parts;
  return [
    `The screen was off for ${s(run.hidden)}.`,
    `${run.playedHidden} of ${run.parts} parts played in that time.`,
    run.silence > 0.5 ? `Longest silence ${s(run.silence)}.` : all ? 'No breaks.' : '',
    all ? '' : `It stopped after ${run.played} of ${run.parts} parts.`,
  ]
    .filter(Boolean)
    .join(' ');
}
