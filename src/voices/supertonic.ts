import type { Say, Tools } from './worker';

// Follows supertonic 1.3.1's own Python (MIT), with its usual settings.
const STEPS = 8;
const SPEED = 1.05;

interface Config {
  ae: { sample_rate: number; base_chunk_size: number };
  ttl: { chunk_compress_factor: number; latent_dim: number };
}
interface StylePart {
  data: number[][][];
  dims: number[];
}

/** The text as Supertonic reads it: plain quotes and dashes, and the language marked. */
export function prepare(text: string): string {
  const plain = text
    .normalize('NFKD')
    .replace(/[–—‑]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’´`]/g, "'")
    .replace(/[_[\]|/#]/g, ' ')
    .replace(/\s+([,.!?;:'])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return `<en>${/[.!?;:,'")\]}…]$/.test(plain) ? plain : `${plain}.`}</en>`;
}

/** Numbers spread like a bell curve, from a fixed seed: the same words sound the same each time. */
function noise(count: number, seed = 7): Float32Array {
  let state = seed;
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  return Float32Array.from({ length: count }, () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()));
}

/** Supertonic 3: how long the words take, what they are, then a few steps from noise to speech. */
export async function start({ ort, json, session }: Tools): Promise<Say> {
  const config = await json<Config>('config');
  const letters = await json<number[]>('letters');
  const length = await session('length');
  const words = await session('words');
  const shape = await session('shape');
  const voicing = await session('voicing');
  const rate = config.ae.sample_rate;
  const block = config.ae.base_chunk_size * config.ttl.chunk_compress_factor;
  const depth = config.ttl.latent_dim * config.ttl.chunk_compress_factor;
  const floats = (data: ArrayLike<number>, dims: number[]) => new ort.Tensor('float32', Float32Array.from(data), dims);
  const styles = new Map<string, { ttl: InstanceType<typeof ort.Tensor>; dp: InstanceType<typeof ort.Tensor> }>();

  return async (piece, voice) => {
    let style = styles.get(voice);
    if (!style) {
      const { style_ttl, style_dp } = await json<{ style_ttl: StylePart; style_dp: StylePart }>(voice);
      style = { ttl: floats(style_ttl.data.flat(2), style_ttl.dims), dp: floats(style_dp.data.flat(2), style_dp.dims) };
      styles.set(voice, style);
    }
    const ids = Array.from(prepare(piece.text), (c) => letters[c.charCodeAt(0)] ?? -1).filter((n) => n >= 0);
    const text_ids = new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]);
    const text_mask = floats(new Float32Array(ids.length).fill(1), [1, 1, ids.length]);

    const { [length.outputNames[0]]: duration } = await length.run({ text_ids, style_dp: style.dp, text_mask });
    const seconds = Number(duration.data[0]) / SPEED;
    const { [words.outputNames[0]]: text_emb } = await words.run({ text_ids, style_ttl: style.ttl, text_mask });

    const blocks = Math.ceil((seconds * rate) / block);
    const latent_mask = floats(new Float32Array(blocks).fill(1), [1, 1, blocks]);
    let latent = floats(noise(depth * blocks), [1, depth, blocks]) as InstanceType<typeof ort.Tensor>;
    for (let step = 0; step < STEPS; step += 1) {
      const next = await shape.run({ noisy_latent: latent, text_emb, style_ttl: style.ttl, text_mask, latent_mask, current_step: floats([step], [1]), total_step: floats([STEPS], [1]) });
      latent = next[shape.outputNames[0]] as InstanceType<typeof ort.Tensor>;
    }
    const { [voicing.outputNames[0]]: sound } = await voicing.run({ latent });
    return { samples: (sound.data as Float32Array).subarray(0, Math.floor(seconds * rate)), rate };
  };
}
