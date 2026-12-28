import { device } from '../lib/device';
import { narratorFiles } from './files';
import type { Sound } from './sound';
import { fileOf, MODEL, MODEL_BYTES } from './voices';
import type { Reply, Request } from './worker';

/** Makes the speech, one sentence at a time in the order asked, in any of the voices. */
export class Narrator {
  private worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private answer: { resolve(reply: Reply): void; reject(error: Error): void } | undefined;
  private queue: Promise<unknown> = Promise.resolve();
  private closed = new AbortController();
  private got = new Map<string, number>();

  private constructor(private progress: (fraction: number) => void) {
    this.worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      if ('needs' in data) void this.fetch(data.needs);
      else if ('error' in data) this.answer?.reject(new Error(data.error));
      else this.answer?.resolve(data);
    };
    // Chrome gives no message when a phone runs out of memory for the worker.
    this.worker.onerror = (event) => this.answer?.reject(new Error(event.message || `The narrator couldn't start on this ${device}.`));
  }

  /** Downloads what it needs, if that isn't on this phone, and starts it. */
  static async start(progress: (fraction: number) => void, stop: AbortSignal): Promise<Narrator> {
    const narrator = new Narrator(progress);
    const close = () => narrator.close();
    stop.addEventListener('abort', close);
    try {
      await narrator.ask({ load: true });
      return narrator;
    } catch (error) {
      narrator.close();
      throw error;
    } finally {
      stop.removeEventListener('abort', close);
    }
  }

  /** Skips the sentence if `stop` comes before its turn. One already being made is finished. */
  async say(text: string, voice: string, stop: AbortSignal): Promise<{ sound: Sound; seconds: number }> {
    const reply = await this.ask({ say: text, voice }, stop);
    if (!('sound' in reply)) throw new Error('The narrator made no sound.');
    return reply;
  }

  /** Stops it and frees its memory. */
  close(): void {
    this.closed.abort();
    this.worker.terminate();
    this.answer?.reject(new Error('Stopped.'));
  }

  private ask(request: Request, stop = this.closed.signal): Promise<Reply> {
    const turn = this.queue.then(() => {
      if (stop.aborted || this.closed.signal.aborted) throw new Error('Stopped.');
      return new Promise<Reply>((resolve, reject) => {
        this.answer = { resolve, reject };
        this.worker.postMessage(request);
      });
    });
    this.queue = turn.catch(() => {});
    return turn;
  }

  private async fetch(name: string): Promise<void> {
    const post = (message: Request, transfer: Transferable[] = []) => this.worker.postMessage(message, transfer);
    try {
      const count = (so: number) => {
        if (!(name in MODEL)) return;
        this.got.set(name, so);
        this.progress([...this.got.values()].reduce((a, b) => a + b, 0) / MODEL_BYTES);
      };
      const bytes = await narratorFiles.get(fileOf(name), count, this.closed.signal);
      post({ file: name, bytes }, [bytes.buffer]);
    } catch (error) {
      post({ file: name, error: error instanceof Error ? error.message : String(error) });
    }
  }
}
