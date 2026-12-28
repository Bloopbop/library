import { Downloads, type Download } from '../lib/downloads';

export const narratorFiles = new Downloads('library-narrator', 'narrator');

/**
 * Clears up after the voice test (0.4.1), a page that has gone: what it
 * downloaded for this narrator is kept, so nobody waits for it twice, and the
 * rest goes. Can come out once every phone has had 0.5.0.
 */
export async function clearVoiceTest(files: Download[]): Promise<void> {
  const old = 'library-voice-test';
  localStorage.removeItem(old);
  const page = new URL(`${import.meta.env.BASE_URL}voices/`, location.origin).href;
  for (const worker of (await navigator.serviceWorker?.getRegistrations()) ?? []) if (worker.scope === page) await worker.unregister();
  if (!(await caches.has(old))) return;
  await narratorFiles.adopt(files, old);
  await caches.delete(old);
}
