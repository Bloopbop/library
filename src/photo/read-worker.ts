import '../lib/no-storage';
import type { Reply } from '../lib/one-job';
import { runtime } from '../lib/onnx';
import type { Dots, Input } from './lines';
import { pageIn } from './reading';
import { characters } from './words';

// Reads a photo of a page, away from the app so that it never stutters.

export interface Request {
  find: Uint8Array;
  read: Uint8Array;
  letters: Uint8Array;
  photo: Dots;
}

async function page({ find, read, letters, photo }: Request, progress: (done: number) => void): Promise<string> {
  const ort = runtime();
  const open = async (model: Uint8Array) => {
    const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
    return async ({ data, width, height }: Input) => {
      const answer = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', data, [1, 3, height, width]) });
      return answer[session.outputNames[0]];
    };
  };
  const [finds, reads] = [await open(find), await open(read)];
  return pageIn(photo, characters(new TextDecoder().decode(letters)), {
    find: async (small) => (await finds(small)).data as Float32Array,
    read: async (line) => {
      const { data, dims } = await reads(line);
      return { answers: data as Float32Array, steps: dims[1] };
    },
    progress,
  });
}

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  const reply = (message: Reply) => self.postMessage(message);
  try {
    reply({ text: await page(data, (done) => reply({ done })) });
  } catch (error) {
    reply({ error: error instanceof Error ? error.message : String(error) });
  }
};
