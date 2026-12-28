import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { DB_NAME, copies, outbox, reading, settings } from './store';

it('keeps the token and unsent notes when a phone updates from the version before books', async () => {
  await new Promise<void>((resolve) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const d = request.result;
      for (const name of ['kv', 'blobs']) d.createObjectStore(name);
      d.createObjectStore('outbox', { keyPath: 'id' });
      d.createObjectStore('covers', { keyPath: 'key' });
      d.createObjectStore('titles', { keyPath: 'slug' });
    };
    request.onsuccess = () => {
      const tx = request.result.transaction(['kv', 'outbox'], 'readwrite');
      tx.objectStore('kv').put({ owner: 'reader', repo: 'vault', token: 'test-token' }, 'settings');
      tx.objectStore('outbox').put({ id: 'a', createdAt: '2026-12-01T00:00:00Z' });
      tx.oncomplete = () => {
        request.result.close();
        resolve();
      };
    };
  });
  expect(await settings.get()).toMatchObject({ token: 'test-token' });
  expect(await outbox.all()).toHaveLength(1);
  expect(await copies.all()).toEqual([]);
  await reading.put({ slug: 'a', cfi: 'epubcfi(/6/2)', chapter: '', fraction: 0, passages: [] });
  expect(await reading.get('a')).toMatchObject({ cfi: 'epubcfi(/6/2)' });
});
