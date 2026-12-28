import { device } from '../lib/device';
import type { Reply, Request } from './hear-worker';
import { RATE } from './hearing';
import { SPEECH, SPEECH_BYTES, speechFiles } from './speech';

/** The words said in a clip, worked out on this phone. `progress` gets how much of the model is here, from 0 to 1. */
export async function writeDown(clip: Blob, progress: (fraction: number) => void, stop: AbortSignal): Promise<string> {
  const sound = await soundOf(clip);
  const got: Record<string, number> = {};
  const get = (part: keyof typeof SPEECH) =>
    speechFiles.get(SPEECH[part], (bytes) => progress(Object.values({ ...got, [part]: (got[part] = bytes) }).reduce((a, b) => a + b, 0) / SPEECH_BYTES), stop);
  const [encoder, decoder, pieces] = await Promise.all([get('encoder'), get('decoder'), get('pieces')]);
  stop.throwIfAborted();
  // Started for each clip and then closed, as it needs a lot of memory.
  const worker = new Worker(new URL('./hear-worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise<string>((resolve, reject) => {
      stop.addEventListener('abort', () => reject(new Error('Stopped.')));
      worker.onmessage = ({ data }: MessageEvent<Reply>) => ('text' in data ? resolve(data.text) : reject(new Error(data.error)));
      worker.onerror = (event) => reject(new Error(event.message || `This ${device} couldn't start writing down speech.`));
      const request: Request = { encoder, decoder, pieces, sound };
      worker.postMessage(request, [encoder.buffer, decoder.buffer, sound.buffer]);
    });
  } finally {
    worker.terminate();
  }
}

/** A clip as the model hears it: one channel, at its own rate. */
async function soundOf(clip: Blob): Promise<Float32Array<ArrayBuffer>> {
  const heard = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await clip.arrayBuffer());
  const mixed = new Float32Array(heard.length);
  for (let c = 0; c < heard.numberOfChannels; c++) heard.getChannelData(c).forEach((x, i) => (mixed[i] += x / heard.numberOfChannels));
  return mixed;
}
