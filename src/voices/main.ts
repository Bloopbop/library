import { mount } from 'svelte';
import '../app.css';
import VoiceTest from './VoiceTest.svelte';

// The voice test: a page of its own at /voices/, to choose the narrator for
// Library by ear on the phone. It comes out once that's settled: docs/voice-test.md.

/** Puts public/voices/sw.js in charge of the page, which takes one reload. Without it, only the phone's own voices are offered. */
async function takeCharge(): Promise<void> {
  if (crossOriginIsolated || !('serviceWorker' in navigator)) return;
  await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}voices/sw.js`);
  await navigator.serviceWorker.ready;
  if (sessionStorage.getItem('library-voices-reloaded')) return;
  sessionStorage.setItem('library-voices-reloaded', '1');
  location.reload();
  await new Promise(() => {});
}

await takeCharge().catch(() => {});
const target = document.getElementById('app');
if (!target) throw new Error('Missing #app element');
mount(VoiceTest, { target });
