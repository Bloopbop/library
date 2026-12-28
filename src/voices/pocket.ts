import { PocketTTSEngine, PRECISION_STEMS } from 'pocket-tts-fast';
import type { Say, Tools } from './worker';

/** Pocket TTS, through pocket-tts-fast's own reading loop. The files come from `read`, so each is checked. */
export async function start({ ort, read, session }: Tools): Promise<Say> {
  const engine = await PocketTTSEngine.load(
    {
      tensor: (type, data, dims) => new ort.Tensor(type as 'float32', data as Float32Array, dims),
      readAsset: (name) => read(name),
      loadModel: async ({ filename, transform }) => {
        if (!transform) return session(filename);
        return ort.InferenceSession.create(transform(await read(filename)), { executionProviders: ['wasm'] });
      },
    },
    { quantizedStems: PRECISION_STEMS['int8-wide'], dynamicCache: 'patch' },
  );
  return async (piece, voice) => {
    await engine.loadEmbeddingAsset(voice, voice);
    const parts: Float32Array[] = [];
    await engine.generate(piece.text, voice, { onChunk: (part) => parts.push(part) });
    const samples = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const part of parts) {
      samples.set(part, at);
      at += part.length;
    }
    return { samples, rate: engine.sampleRate };
  };
}
