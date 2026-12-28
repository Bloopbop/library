import { ENGINES, fileOf, sizeOf, type EngineId } from './engines';
import { getFile } from './files';
import type { Piece } from './passage';
import type { Sound } from './sound';
import type { Reply, Request } from './worker';

/** A loaded engine, reading one piece at a time in the order asked. */
export class Narrator {
  private worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private answer: { resolve(reply: Reply): void; reject(error: Error): void } | undefined;
  private queue: Promise<unknown> = Promise.resolve();
  private closed = new AbortController();
  private got = new Map<string, number>();

  private constructor(
    private engine: EngineId,
    private progress: (fraction: number) => void,
  ) {
    this.worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      if ('needs' in data) void this.fetch(data.needs);
      else if ('error' in data) this.answer?.reject(new Error(data.error));
      else this.answer?.resolve(data);
    };
    // Chrome gives no message when a phone runs out of memory for the worker.
    this.worker.onerror = (event) => this.answer?.reject(new Error(event.message || "The voice couldn't start on this phone."));
  }

  /** Downloads what the engine needs, if it isn't on this phone, and starts it. */
  static async start(engine: EngineId, progress: (fraction: number) => void, stop: AbortSignal): Promise<Narrator> {
    const narrator = new Narrator(engine, progress);
    const close = () => narrator.close();
    stop.addEventListener('abort', close);
    try {
      await narrator.ask({ load: engine });
      return narrator;
    } catch (error) {
      narrator.close();
      throw error;
    } finally {
      stop.removeEventListener('abort', close);
    }
  }

  /** Skips the piece if `stop` comes before its turn. One already being made is finished. */
  async say(piece: Piece, voice: string, stop: AbortSignal): Promise<{ sound: Sound; seconds: number }> {
    const reply = await this.ask({ say: piece, voice }, stop);
    if (!('sound' in reply)) throw new Error('The voice gave no sound.');
    return reply;
  }

  /** Settles when nothing is being made, so what's left of an earlier passage doesn't slow the next. */
  async idle(): Promise<void> {
    await this.queue;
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
    const engine = ENGINES[this.engine];
    const post = (message: Request, transfer: Transferable[] = []) => this.worker.postMessage(message, transfer);
    try {
      const count = (so: number) => {
        if (!(name in engine.files)) return;
        this.got.set(name, so);
        this.progress([...this.got.values()].reduce((a, b) => a + b, 0) / sizeOf(engine));
      };
      const bytes = await getFile(fileOf(engine, name), count, this.closed.signal);
      post({ file: name, bytes }, [bytes.buffer]);
    } catch (error) {
      post({ file: name, error: error instanceof Error ? error.message : String(error) });
    }
  }
}
