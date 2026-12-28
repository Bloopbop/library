import '../lib/no-storage';
import { runtime } from '../lib/onnx';
import { asText, BANDS, picture, piecesIn } from './hearing';

// Writes down speech, away from the page so that the page never stutters.

export interface Request {
  encoder: Uint8Array;
  decoder: Uint8Array;
  pieces: Uint8Array;
  /** One channel, at the rate in hearing.ts. */
  sound: Float32Array;
}
export type Reply = { text: string } | { error: string };

/** How much the second part of the model remembers of what was said. */
const MEMORY = [1, 1, 640];

async function hear({ encoder, decoder, pieces, sound }: Request): Promise<string> {
  const ort = runtime();
  const open = (model: Uint8Array) => ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
  const known = new TextDecoder().decode(pieces).trim().split('\n').map((line) => line.slice(0, line.lastIndexOf(' ')));

  const { data, steps } = picture(sound);
  const first = await open(encoder);
  const { outputs, encoded_lengths } = await first.run({ audio_signal: new ort.Tensor('float32', data, [1, BANDS, steps]), length: new ort.Tensor('int64', [BigInt(steps)], [1]) });
  const heard = outputs.data as Float32Array;
  const [, size, moments] = outputs.dims;
  await first.release();

  const second = await open(decoder);
  const nothing = () => new ort.Tensor('float32', new Float32Array(640), MEMORY);
  let memory = [nothing(), nothing()];
  const said = await piecesIn(Number(encoded_lengths.data[0]), known.length, async (moment, last) => {
    const now = Float32Array.from({ length: size }, (_, i) => heard[i * moments + moment]);
    const answer = await second.run({
      encoder_outputs: new ort.Tensor('float32', now, [1, size, 1]),
      targets: new ort.Tensor('int32', [last], [1, 1]),
      target_length: new ort.Tensor('int32', [1], [1]),
      input_states_1: memory[0],
      input_states_2: memory[1],
    });
    return { scores: answer.outputs.data as Float32Array, take: () => (memory = [answer.output_states_1, answer.output_states_2] as typeof memory) };
  });
  return asText(said.map((piece) => known[piece]));
}

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  const reply = (message: Reply) => self.postMessage(message);
  try {
    reply({ text: await hear(data) });
  } catch (error) {
    reply({ error: error instanceof Error ? error.message : String(error) });
  }
};
