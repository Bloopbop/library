/** What a worker says of its one job: how far it is, from 0 to 1, then the words it made or what went wrong. */
export type Reply = { done: number } | { text: string } | { error: string };

/** Starts a worker for one job and closes it after, as a model needs a lot of memory. */
export async function oneJob(start: () => Worker, request: unknown, give: Transferable[], stop: AbortSignal, broken: string, progress?: (done: number) => void): Promise<string> {
  const worker = start();
  try {
    return await new Promise<string>((resolve, reject) => {
      stop.addEventListener('abort', () => reject(new Error('Stopped.')));
      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        if ('done' in data) progress?.(data.done);
        else if ('text' in data) resolve(data.text);
        else reject(new Error(data.error));
      };
      worker.onerror = (event) => reject(new Error(event.message || broken));
      worker.postMessage(request, give);
    });
  } finally {
    worker.terminate();
  }
}
