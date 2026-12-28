// What Parakeet, the model that turns speech into words, needs done around it: sound made
// into the picture of pitches it looks at, and its answer made into words. The numbers here
// are the ones it was trained with (NVIDIA NeMo's preprocessor).

/** Samples a second in the sound it hears. */
export const RATE = 16_000;
const SIZE = 512;
const HOP = 160;
const WINDOW = 400;
export const BANDS = 80;

const windowed = Float64Array.from({ length: SIZE }, (_, i) => {
  const at = i - (SIZE - WINDOW) / 2;
  return at < 0 || at >= WINDOW ? 0 : 0.5 - 0.5 * Math.cos((2 * Math.PI * at) / (WINDOW - 1));
});

/** Pitch as the ear hears it: even steps up to 1000 Hz, then even ratios. */
const toMel = (hz: number) => (hz < 1000 ? (3 * hz) / 200 : 15 + (27 * Math.log(hz / 1000)) / Math.log(6.4));
const toHz = (mel: number) => (mel < 15 ? (200 * mel) / 3 : 1000 * Math.exp((Math.log(6.4) * (mel - 15)) / 27));

/** For each band, how much it takes from each frequency, from the first it takes any from. */
const bands = Array.from({ length: BANDS }, (_, band) => {
  const [low, middle, high] = [0, 1, 2].map((i) => toHz((toMel(RATE / 2) * (band + i)) / (BANDS + 1)));
  const share = Array.from({ length: SIZE / 2 + 1 }, (_, i) => {
    const hz = (i * RATE) / SIZE;
    return (Math.max(0, Math.min((hz - low) / (middle - low), (high - hz) / (high - middle))) * 2) / (high - low);
  });
  const first = share.findIndex(Boolean);
  return { first, share: share.slice(first, share.findLastIndex(Boolean) + 1) };
});

/** The strength of each band, for every hundredth of a second: band after band, as the model takes them. */
export function picture(sound: Float32Array): { data: Float32Array; steps: number } {
  const steps = Math.floor(sound.length / HOP);
  const data = new Float32Array(BANDS * steps);
  const [real, imaginary] = [new Float64Array(SIZE), new Float64Array(SIZE)];
  for (let step = 0; step < steps; step++) {
    const from = step * HOP - SIZE / 2;
    for (let i = 0; i < SIZE; i++) {
      const at = from + i;
      // The higher pitches are made a little stronger, as they are weaker in speech.
      real[i] = at < 0 || at >= sound.length ? 0 : windowed[i] * (sound[at] - (at ? 0.97 * sound[at - 1] : 0));
    }
    imaginary.fill(0);
    transform(real, imaginary);
    bands.forEach(({ first, share }, band) => {
      let sum = 0;
      share.forEach((part, i) => (sum += part * (real[first + i] ** 2 + imaginary[first + i] ** 2)));
      data[band * steps + step] = Math.log(sum + 2 ** -24);
    });
  }
  // Each band by its own average, so a loud or muffled recording looks like any other.
  for (let band = 0; band < BANDS; band++) {
    const row = data.subarray(band * steps, (band + 1) * steps);
    const mean = row.reduce((n, x) => n + x, 0) / steps;
    const spread = Math.sqrt(row.reduce((n, x) => n + (x - mean) ** 2, 0) / Math.max(1, steps - 1)) + 1e-5;
    row.forEach((x, i) => (row[i] = (x - mean) / spread));
  }
  return { data, steps };
}

/** The fast Fourier transform, in place. */
function transform(real: Float64Array, imaginary: Float64Array): void {
  const n = real.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) for (const x of [real, imaginary]) [x[i], x[j]] = [x[j], x[i]];
  }
  for (let length = 2; length <= n; length *= 2) {
    const half = length / 2;
    for (let k = 0; k < half; k++) {
      const angle = (-2 * Math.PI * k) / length;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      for (let i = k; i < n; i += length) {
        const j = i + half;
        const [a, b] = [real[j] * c - imaginary[j] * s, real[j] * s + imaginary[j] * c];
        [real[j], imaginary[j]] = [real[i] - a, imaginary[i] - b];
        real[i] += a;
        imaginary[i] += b;
      }
    }
  }
}

/** What the model makes of one moment: how likely each piece of a word is, then how far to move on. */
export interface Guess {
  scores: Float32Array;
  /** Goes on from this guess: called when its piece is one that was said. */
  take(): void;
}

/** At one moment, more pieces than this means that it's stuck. */
const MOST = 10;

/**
 * The pieces of words said. The model is asked about a moment of the sound, given the last piece
 * it heard, and says what comes next and how many moments later. Its last piece means "nothing more here".
 */
export async function piecesIn(moments: number, known: number, ask: (moment: number, last: number) => Promise<Guess>): Promise<number[]> {
  const nothing = known - 1;
  const said: number[] = [];
  for (let moment = 0, here = 0; moment < moments; ) {
    const guess = await ask(moment, said.at(-1) ?? nothing);
    const piece = highest(guess.scores, 0, known);
    let on = highest(guess.scores, known, guess.scores.length);
    if (piece !== nothing) {
      said.push(piece);
      guess.take();
      here++;
    }
    if (!on && (piece === nothing || here >= MOST)) on = 1;
    if (on) here = 0;
    moment += on;
  }
  return said;
}

function highest(scores: Float32Array, from: number, to: number): number {
  let best = from;
  for (let i = from + 1; i < to; i++) if (scores[i] > scores[best]) best = i;
  return best - from;
}

/** Pieces as words: one that starts a word is marked. It writes "mister" out, as its lessons did. */
export function asText(pieces: string[]): string {
  return pieces
    .join('')
    .replace(/▁/g, ' ')
    .trim()
    .replace(/\bmister (?=\p{Lu})/gu, 'Mr. ')
    .replace(/\b(missus|missis) (?=\p{Lu})/gu, 'Mrs. ')
    .replace(/^\p{Ll}/u, (first) => first.toUpperCase());
}
