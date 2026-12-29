import { device } from '../lib/device';
import { oneJob } from '../lib/one-job';
import type { Request } from './hear-worker';
import { RATE } from './hearing';
import { SPEECH, speechFiles } from './speech';

/** The words said in a clip, worked out on this phone. `progress` gets how much of the model is here, from 0 to 1. */
export async function writeDown(clip: Blob, progress: (fraction: number) => void, stop: AbortSignal): Promise<string> {
  const sound = await soundOf(clip);
  const model = await speechFiles.all(SPEECH, progress, stop);
  stop.throwIfAborted();
  const start = () => new Worker(new URL('./hear-worker.ts', import.meta.url), { type: 'module' });
  const request: Request = { ...model, sound };
  return oneJob(start, request, [model.encoder.buffer, model.decoder.buffer, sound.buffer], stop, `This ${device} couldn't start writing down speech.`);
}

/** A clip as the model hears it: one channel, at its own rate. */
async function soundOf(clip: Blob): Promise<Float32Array<ArrayBuffer>> {
  const heard = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await clip.arrayBuffer());
  const mixed = new Float32Array(heard.length);
  for (let c = 0; c < heard.numberOfChannels; c++) heard.getChannelData(c).forEach((x, i) => (mixed[i] += x / heard.numberOfChannels));
  return mixed;
}
