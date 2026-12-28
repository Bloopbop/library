import type { Say, Tools } from './worker';

const RATE = 24_000;
/** Numbers in a voice's style for each length of text, up to 509 sounds. */
const STYLE = 256;

/** Kokoro 82M: one model, given the sounds of the words and a voice's style for that many sounds. */
export async function start({ ort, read, json, session }: Tools): Promise<Say> {
  const { model } = await json<{ model: { vocab: Record<string, number> } }>('tokenizer');
  const net = await session('model');
  const styles = new Map<string, Float32Array>();
  return async (piece, voice) => {
    let style = styles.get(voice);
    if (!style) styles.set(voice, (style = new Float32Array((await read(voice)).buffer)));
    // British voices' names start with b.
    const sounds = Array.from(voice.startsWith('b') ? piece.gb : piece.us, (s) => model.vocab[s]).filter((n) => n !== undefined);
    const at = Math.min(sounds.length, 509) * STYLE;
    const { waveform } = await net.run({
      input_ids: new ort.Tensor('int64', BigInt64Array.from([0, ...sounds, 0], BigInt), [1, sounds.length + 2]),
      style: new ort.Tensor('float32', style.slice(at, at + STYLE), [1, STYLE]),
      speed: new ort.Tensor('float32', [1], [1]),
    });
    return { samples: waveform.data as Float32Array, rate: RATE };
  };
}
