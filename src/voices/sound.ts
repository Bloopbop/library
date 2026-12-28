/** Mono sound from a voice: samples from -1 to 1. */
export interface Sound {
  samples: Float32Array;
  rate: number;
}

/** Speech at this level plays about as loud as an audiobook. */
const TARGET = 0.1;
const QUIET = 0.006;

/** How much to turn a voice up or down, so no voice wins the test by being louder. Pauses don't count. */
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

/** Takes the silence off both ends and adds the pause that follows, so every voice is paced alike. */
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

/** A 16-bit WAV file. */
export function wav({ samples, rate }: Sound, level = 1): Blob {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s * level)) * 32767, true));
  return new Blob([view], { type: 'audio/wav' });
}
