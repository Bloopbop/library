import './no-storage';
import * as ort from 'onnxruntime-web/wasm';
import glue from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import type { EngineId } from './engines';
import * as kokoro from './kokoro';
import type { Piece } from './passage';
import * as pocket from './pocket';
import type { Sound } from './sound';
import * as supertonic from './supertonic';

// Makes the speech, away from the page so that it never stutters. One worker holds one engine.

export type Request = { load: EngineId } | { say: Piece; voice: string } | { file: string; bytes?: Uint8Array<ArrayBuffer>; error?: string };
export type Reply = { needs: string } | { ready: true } | { sound: Sound; seconds: number } | { error: string };

/** What an engine gets to work with. */
export interface Tools {
  ort: typeof ort;
  /** One of the engine's files, which the page downloads and checks. */
  read(name: string): Promise<Uint8Array<ArrayBuffer>>;
  json<T>(name: string): Promise<T>;
  session(name: string): Promise<ort.InferenceSession>;
}

/** Says a piece in one of the engine's voices. */
export type Say = (piece: Piece, voice: string) => Promise<Sound>;

const START: Record<EngineId, (tools: Tools) => Promise<Say>> = { kokoro: kokoro.start, pocket: pocket.start, supertonic: supertonic.start };
const waiting = new Map<string, { resolve(bytes: Uint8Array<ArrayBuffer>): void; reject(error: Error): void }>();
let say: Say | undefined;

function reply(message: Reply, transfer: Transferable[] = []) {
  self.postMessage(message, { transfer });
}

function read(name: string): Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    waiting.set(name, { resolve, reject });
    reply({ needs: name });
  });
}

const session: Tools['session'] = async (name) => ort.InferenceSession.create(await read(name), { executionProviders: ['wasm'] });

async function load(engine: EngineId): Promise<void> {
  // More than four rarely helps, and leaves nothing for the rest of the phone.
  ort.env.wasm.numThreads = Math.max(1, Math.min(4, navigator.hardwareConcurrency));
  ort.env.wasm.wasmPaths = { mjs: new URL(glue, location.href).href, wasm: new URL(wasm, location.href).href };
  say = await START[engine]({ ort, read, json: async (name) => JSON.parse(new TextDecoder().decode(await read(name))), session });
  reply({ ready: true });
}

async function speak(piece: Piece, voice: string): Promise<void> {
  if (!say) throw new Error('No voice has been loaded.');
  const from = performance.now();
  const { samples, rate } = await say(piece, voice);
  const seconds = (performance.now() - from) / 1000;
  const own = samples.slice(); // Not a view of the engine's memory, which can't be handed over.
  reply({ sound: { samples: own, rate }, seconds }, [own.buffer]);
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
    await ('load' in data ? load(data.load) : speak(data.say, data.voice));
  } catch (error) {
    reply({ error: error instanceof Error ? error.message : String(error) });
  }
};
