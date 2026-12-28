import '../lib/no-storage';
import { lookThrough, type Found } from './look';

// Looks through an audiobook's files away from the page: they come from anywhere, and part of
// the code that reads them is other people's.

export type Reply = { done: number } | { found: Found } | { error: string };

self.onmessage = async ({ data }: MessageEvent<File[]>) => {
  const reply = (message: Reply) => self.postMessage(message);
  try {
    reply({ found: await lookThrough(data, (done) => reply({ done })) });
  } catch (error) {
    reply({ error: error instanceof Error ? error.message : String(error) });
  }
};
