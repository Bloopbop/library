/** Mono sound from a voice: samples from -1 to 1. */
export interface Sound {
  samples: Float32Array;
  rate: number;
}

/** Speech at this level plays about as loud as an audiobook. */
const TARGET = 0.1;
const QUIET = 0.006;

/** How much to turn a voice up or down, so every narrator is as loud. Pauses don't count. */
export function levelFor({ samples }: Sound): number {
  let sum = 0;
  let count = 0;
  let peak = 0;
  for (const s of samples) {
    const size = Math.abs(s);
    if (size > peak) peak = size;
    if (size > QUIET) {
      sum += s * s;
      count += 1;
    }
  }
  if (!count) return 1;
  return Math.min(TARGET / Math.sqrt(sum / count), 0.97 / peak);
}

/** Takes the silence off both ends and adds the pause that follows, so every narrator is paced alike. */
export function pace({ samples, rate }: Sound, pause: number): Sound {
  let from = 0;
  let to = samples.length;
  while (from < to && Math.abs(samples[from]) < QUIET) from += 1;
  while (to > from && Math.abs(samples[to - 1]) < QUIET) to -= 1;
  const margin = Math.round(rate * 0.06);
  const words = samples.subarray(Math.max(0, from - margin), Math.min(samples.length, to + margin));
  const paced = new Float32Array(words.length + Math.round(rate * pause));
  paced.set(words);
  return { samples: paced, rate };
}
