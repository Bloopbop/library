import '../lib/no-storage';
import * as ort from 'onnxruntime-web/wasm';
import glue from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { PocketTTSEngine, PRECISION_STEMS } from 'pocket-tts-fast';
import { modest } from './memory';
import type { Sound } from './sound';

// Makes the speech with Pocket TTS, away from the page so that the page never stutters.

export type Request = { load: true } | { say: string; voice: string } | { file: string; bytes?: Uint8Array<ArrayBuffer>; error?: string };
export type Reply = { needs: string } | { ready: true } | { sound: Sound; seconds: number } | { error: string };

const waiting = new Map<string, { resolve(bytes: Uint8Array<ArrayBuffer>): void; reject(error: Error): void }>();
let engine: PocketTTSEngine | undefined;

function reply(message: Reply, transfer: Transferable[] = []) {
  self.postMessage(message, { transfer });
}

/** One of the narrator's files, which the page downloads and checks. */
function read(name: string): Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    waiting.set(name, { resolve, reject });
    reply({ needs: name });
  });
}

async function load(): Promise<void> {
  WebAssembly.Memory = modest(WebAssembly.Memory);
  // More than four rarely helps, and leaves nothing for the rest of the phone.
  ort.env.wasm.numThreads = Math.max(1, Math.min(4, navigator.hardwareConcurrency));
  ort.env.wasm.wasmPaths = { mjs: new URL(glue, location.href).href, wasm: new URL(wasm, location.href).href };
  engine = await PocketTTSEngine.load(
    {
      tensor: (type, data, dims) => new ort.Tensor(type as 'float32', data as Float32Array, dims),
      readAsset: read,
      loadModel: async ({ filename, transform }) => {
        const model = await read(filename);
        return ort.InferenceSession.create(transform ? transform(model) : model, { executionProviders: ['wasm'] });
      },
    },
    { quantizedStems: PRECISION_STEMS['int8-wide'], dynamicCache: 'patch' },
  );
  // It cuts longer text wherever the count runs out, even inside a word. The page
  // already splits long sentences where a reader would breathe (text.ts).
  engine.bundle.max_token_per_chunk = 200;
  reply({ ready: true });
}

async function speak(text: string, voice: string): Promise<void> {
  if (!engine) throw new Error("The narrator hasn't started.");
  const from = performance.now();
  await engine.loadEmbeddingAsset(voice, voice);
  const parts: Float32Array[] = [];
  await engine.generate(text, voice, { onChunk: (part) => parts.push(part) });
  const samples = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    samples.set(part, at);
    at += part.length;
  }
  reply({ sound: { samples, rate: engine.sampleRate }, seconds: (performance.now() - from) / 1000 }, [samples.buffer]);
}

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  if ('file' in data) {
    const asked = waiting.get(data.file);
    waiting.delete(data.file);
    if (data.bytes) asked?.resolve(data.bytes);
    else asked?.reject(new Error(data.error));
    return;
  }
  try {
    await ('load' in data ? load() : speak(data.say, data.voice));
  } catch (error) {
    reply({ error: error instanceof Error ? error.message : String(error) });
  }
};
