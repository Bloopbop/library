import { mount } from 'svelte';
import { registerSW } from 'virtual:pwa-register';
import App from './App.svelte';
import './app.css';
import { clearVoiceTest } from './narrator/files';
import { MODEL } from './narrator/voices';

// Installs the offline shell and keeps it up to date.
registerSW({ immediate: true });
clearVoiceTest(Object.values(MODEL)).catch(() => {}); // Tried again next time.

const target = document.getElementById('app');
if (!target) throw new Error('Missing #app element');

mount(App, { target });
