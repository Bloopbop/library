<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import { megabytes } from '../lib/format';
  import { ENGINES, sizeOf, type Engine, type EngineId, type Voice } from './engines';
  import { isKept, removeFiles } from './files';
  import { Narrator } from './narrator';
  import { LONG, SAMPLE } from './passage';
  import { spoken, spokenByPhone } from './player';
  import { forClaude, forgetResults, savedResults, saveResults, type Results } from './results';
  import { describe, describeHidden, perform, type Part } from './run';

  const engines = Object.values(ENGINES);
  /** The headers from sw.js are in place, so the downloaded voices can run, and only as the policy there allows. */
  const ready = crossOriginIsolated;

  let results = $state<Results>(savedResults());
  let kept = $state<Partial<Record<EngineId, boolean>>>({});
  let chosen = $state<Record<string, string>>(Object.fromEntries(engines.map((e) => [e.id, e.voices[0].id])));
  let phoneVoices = $state.raw<SpeechSynthesisVoice[]>([]);
  let phoneVoice = $state('');
  /** Getting an engine ready (a fraction, from 0 to 1), making the first words, or playing. */
  type Doing = 'loading' | 'making' | 'playing';
  type Show = (doing: Doing, fraction?: number) => void;
  /** What's going on, if anything. */
  let now = $state.raw<{ name: string; doing: Doing; fraction?: number; screenOff: boolean } | null>(null);
  /** The last voice played, which the screen-off test uses. */
  let last = $state.raw<{ name: string; play: (screenOff: boolean) => void } | null>(null);
  let copied = $state(false);
  let audio: HTMLAudioElement;
  let narrator: { id: EngineId; it: Narrator } | undefined;
  let stopping = new AbortController();

  $effect(() => saveResults($state.snapshot(results)));

  async function checkKept() {
    for (const e of engines) kept[e.id] = await isKept(Object.values(e.files));
  }
  void checkKept();

  function findPhoneVoices() {
    phoneVoices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith('en'));
    phoneVoice ||= phoneVoices[0]?.voiceURI ?? '';
  }
  if ('speechSynthesis' in window) {
    findPhoneVoices();
    speechSynthesis.addEventListener('voiceschanged', findPhoneVoices);
  }

  function stop() {
    stopping.abort();
    now = null;
    delete results.testing;
  }

  async function play(name: string, screenOff: boolean, getParts: (signal: AbortSignal, show: Show) => Promise<Part[]>) {
    stop();
    const { signal } = (stopping = new AbortController());
    const show: Show = (doing, fraction) => {
      if (!signal.aborted) now = { name, doing, fraction, screenOff };
    };
    results.voices[name] ??= {};
    const voice = results.voices[name]; // Read back: Svelte watches this one, not the object just made.
    delete voice.error;
    copied = false;
    try {
      show('loading');
      const parts = await getParts(signal, show);
      if (signal.aborted) return;
      show('making');
      if (screenOff) results.testing = name;
      const run = await perform(parts, signal, () => show('playing'));
      if (!signal.aborted) voice[screenOff ? 'screenOff' : 'sample'] = run;
    } catch (error) {
      if (!signal.aborted) {
        voice.error = error instanceof Error ? error.message : String(error);
        narrator?.it.close(); // It may be broken, so the next try starts a new one.
        narrator = undefined;
      }
    } finally {
      if (!signal.aborted) stop();
    }
  }

  function playVoice(engine: Engine, voice: Voice, screenOff = false) {
    const name = `${engine.name}, ${voice.name}`;
    last = { name, play: (off) => playVoice(engine, voice, off) };
    void play(name, screenOff, async (signal, show) => {
      if (narrator?.id !== engine.id) {
        narrator?.it.close(); // One at a time: each takes hundreds of megabytes of memory.
        narrator = undefined;
        const it = await Narrator.start(engine.id, (fraction) => show('loading', fraction), signal);
        narrator = { id: engine.id, it };
        void checkKept();
      }
      const { it } = narrator;
      await it.idle();
      if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: 'The War of the Worlds', artist: voice.name, album: 'Library voice test' });
      return spoken(screenOff ? LONG : SAMPLE, it, voice.id, audio, signal);
    });
  }

  function playPhone(screenOff = false) {
    const voice = phoneVoices.find((v) => v.voiceURI === phoneVoice);
    if (!voice) return;
    const name = `This phone, ${voice.name}`;
    last = { name, play: playPhone };
    void play(name, screenOff, async (signal) => spokenByPhone(screenOff ? LONG : SAMPLE, voice, signal));
  }

  async function copy() {
    await navigator.clipboard.writeText(forClaude($state.snapshot(results)));
    copied = true;
  }

  async function remove() {
    stop();
    narrator?.it.close();
    narrator = undefined;
    await removeFiles();
    results = { voices: {} };
    forgetResults();
    await checkKept();
  }

  const status = $derived(
    !now ? '' : now.doing === 'loading' ? (now.fraction != null && now.fraction < 1 ? `Getting the voice, ${Math.floor(now.fraction * 100)}%` : 'Starting the voice…') : now.doing === 'making' ? 'Making the first words…' : 'Playing',
  );
  const tested = $derived(Object.values(results.voices).some((v) => v.sample || v.screenOff || v.error));
</script>

{#snippet outcome(name: string)}
  {@const voice = results.voices[name]}
  <div role="status">
    {#if now?.name === name}
      <p class="meta">{status}{now.screenOff && now.doing === 'playing' ? '. Turn the screen off now.' : ''}</p>
    {:else if voice?.error}
      <p class="notice error">{voice.error}</p>
    {:else if voice?.sample}
      <p class="meta">{describe(voice.sample)}</p>
    {/if}
  </div>
{/snippet}

<header class="hdr">
  <h1 class="t-xl">Voice test</h1>
  <a class="ibtn is-soft" href={import.meta.env.BASE_URL} aria-label="Back to Library"><Icon name="back" /></a>
</header>

<main class="test">
  <p class="pad body intro">
    The same half minute of <em>The War of the Worlds</em> in each free voice, to choose who reads in Library. Listen for a voice you could
    spend a book with.
  </p>
  {#if !ready}
    <p class="pad notice" role="alert">The downloaded voices can't run in this browser, or not until this page is opened again. The phone's own voices still work.</p>
  {/if}

  {#each engines as engine (engine.id)}
    {@const name = `${engine.name}, ${engine.voices.find((v) => v.id === chosen[engine.id])?.name}`}
    <section class="card block-card" data-testid={engine.id}>
      <h2 class="t-m">{engine.name}</h2>
      <p class="meta">{engine.about} {kept[engine.id] ? 'Downloaded.' : `Playing it downloads ${megabytes(sizeOf(engine))} once, so use Wi-Fi.`}</p>
      <label class="field">
        <span class="label">Voice</span>
        <select class="field-input" bind:value={chosen[engine.id]}>
          {#each engine.voices as voice (voice.id)}<option value={voice.id}>{voice.name}{voice.about ? `, ${voice.about}` : ''}</option>{/each}
        </select>
      </label>
      {#if now?.name === name && !now.screenOff}
        <button class="lib-btn" onclick={stop}>Stop</button>
        {#if now.doing === 'loading'}<progress value={now.fraction ?? 0} aria-label="Getting the voice"></progress>{/if}
      {:else}
        <button class="lib-btn lib-btn-primary" disabled={!ready} onclick={() => playVoice(engine, engine.voices.find((v) => v.id === chosen[engine.id])!)}>Play</button>
      {/if}
      {@render outcome(name)}
    </section>
  {/each}

  <section class="card block-card" data-testid="phone">
    <h2 class="t-m">This phone's own voices</h2>
    {#if phoneVoices.length}
      {@const name = `This phone, ${phoneVoices.find((v) => v.voiceURI === phoneVoice)?.name}`}
      <p class="meta">Nothing to download. More can be added in the phone's text-to-speech settings.</p>
      <label class="field">
        <span class="label">Voice</span>
        <select class="field-input" bind:value={phoneVoice}>
          {#each phoneVoices as voice (voice.voiceURI)}<option value={voice.voiceURI}>{voice.name}{voice.localService ? '' : ' (needs a connection)'}</option>{/each}
        </select>
      </label>
      {#if now?.name === name && !now.screenOff}
        <button class="lib-btn" onclick={stop}>Stop</button>
      {:else}
        <button class="lib-btn lib-btn-primary" onclick={() => playPhone()}>Play</button>
      {/if}
      {@render outcome(name)}
    {:else}
      <p class="meta">This browser offers no English voices.</p>
    {/if}
  </section>

  <section class="card block-card" data-testid="screen-off">
    <h2 class="t-m">With the screen off</h2>
    <p class="meta">Reads for two to three minutes. Start it, turn the screen off, and come back when it stops.</p>
    {#if now?.screenOff}
      <button class="lib-btn" onclick={stop}>Stop</button>
      <p class="body" role="status">{status}{now.doing === 'playing' ? '. Turn the screen off now.' : ''}</p>
    {:else if last}
      <button class="lib-btn lib-btn-primary" onclick={() => last?.play(true)}>Start with {last.name.split(', ')[1]}</button>
    {:else}
      <p class="body">Play a voice above first. The test uses the last one you played.</p>
    {/if}
    {#each Object.entries(results.voices) as [name, voice] (name)}
      {#if voice.screenOff}<p class="meta"><strong>{name}.</strong> {describeHidden(voice.screenOff)}</p>{/if}
    {/each}
  </section>

  <section class="card block-card">
    <h2 class="t-m">When you've listened</h2>
    <p class="meta">Copy the results, paste them to Claude, and say which voice you liked.</p>
    <button class="lib-btn" disabled={!tested} onclick={copy}>{copied ? 'Copied' : 'Copy the results'}</button>
    {#if Object.values(kept).some(Boolean) || tested}
      <button class="lib-btn lib-btn-quiet" onclick={remove}>Remove voices and results</button>
    {/if}
  </section>

  <p class="pad meta credit">{engines.map((e) => e.credit).join(' ')} Words: H. G. Wells, 1898.</p>
</main>
<audio bind:this={audio} preload="auto"></audio>

<style>
  .test { padding-bottom: var(--space-6); }
  .intro { margin-bottom: var(--space-5); }
  .notice.pad { margin-bottom: var(--space-3); }
  .field { width: 100%; margin-top: 0; }
  select { appearance: auto; background: var(--surface-sunken, var(--ground)); }
  progress { width: 100%; accent-color: var(--accent); }
</style>
