<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';
  import { cut, whereHeard } from '../audiobook/clips';
  import { writeDown } from '../audiobook/hear';
  import { canWriteDown, SPEECH_BYTES } from '../audiobook/speech';
  import type { Audiobook, Clip } from '../audiobook/types';
  import { device } from '../lib/device';
  import { clock, megabytes } from '../lib/format';
  import { oneSound } from '../lib/one-sound';
  import { percent, tidy } from '../lib/passages';
  import { sounds } from '../lib/store';

  // The last 30 seconds: its sound, the words in it to put right, and room for a thought.
  // Or one saved before, to hear, copy or remove.
  let {
    book,
    clip,
    saved,
    onsave,
    oncopy,
    onremove,
    ongo,
    onclose,
  }: {
    book: Audiobook;
    clip: Clip;
    saved: boolean;
    onsave: (clip: Clip, sound?: Blob) => void;
    /** Says whether it was copied. */
    oncopy: (clip: Clip) => Promise<boolean>;
    onremove: () => void;
    ongo: () => void;
    onclose: () => void;
  } = $props();

  let dialog = $state<HTMLDialogElement>();
  let heading = $state<HTMLElement>();
  let sound = $state.raw<Blob>();
  // svelte-ignore state_referenced_locally: it starts as it was, and is then the reader's to change.
  let text = $state(clip.text);
  let thought = $state('');
  /** "offer" when the model that writes down speech has to be downloaded first. */
  let words = $state<'offer' | 'getting' | 'writing' | 'done'>('writing');
  let got = $state(0);
  let trouble = $state('');
  let copied = $state(false);
  const closed = new AbortController();
  const finished = $derived<Clip>({ ...clip, text: tidy(text), thought: thought.trim() });

  onMount(() => {
    dialog?.showModal();
    heading?.focus(); // So the keyboard stays down until a field is tapped.
    void begin();
    return () => {
      closed.abort();
      hush();
    };
  });

  async function begin() {
    try {
      if (saved) return void (sound = await sounds.get(clip.id));
      if (!(await canWriteDown())) words = 'offer';
      sound = await cut(book, clip);
      if (words !== 'offer') await write();
    } catch (error) {
      trouble = error instanceof Error ? error.message : String(error);
      words = 'done';
    }
  }

  async function write() {
    if (!sound) return;
    words = 'writing';
    trouble = '';
    try {
      const said = await writeDown(sound, (fraction) => ((got = fraction), (words = fraction < 1 ? 'getting' : 'writing')), closed.signal);
      if (closed.signal.aborted) return;
      text = said;
      if (!said) trouble = 'No words were heard in it.';
      words = 'done';
    } catch (error) {
      if (closed.signal.aborted) return;
      trouble = error instanceof Error ? error.message : String(error);
      words = (await canWriteDown()) ? 'done' : 'offer';
    }
  }

  // --- Hearing it again
  let playing = $state(false);
  let audio: HTMLAudioElement | undefined;
  function hear() {
    if (playing) return hush();
    if (!sound) return;
    if (!audio) {
      audio = new Audio(URL.createObjectURL(sound));
      audio.onended = audio.onpause = () => (playing = false);
    }
    oneSound(hush);
    playing = true;
    audio.play().catch(() => (playing = false));
  }
  function hush() {
    audio?.pause();
    if (closed.signal.aborted && audio) URL.revokeObjectURL(audio.src);
  }

  function finish(then: () => void) {
    dialog?.close();
    then();
  }
</script>

<dialog class="sheet" bind:this={dialog} {onclose} aria-labelledby="clip-heading">
  <form class="lib-sheet" onsubmit={(event) => (event.preventDefault(), finish(() => onsave(finished, sound)))}>
    <h2 id="clip-heading" class="t-m" tabindex="-1" bind:this={heading}>{saved ? 'Passage' : 'The last 30 seconds'}</h2>
    <p class="meta">{whereHeard(clip)}</p>
    {#if sound}
      <button type="button" class="lib-btn hear" onclick={hear}><Icon name={playing ? 'pause' : 'play'} /> {playing ? 'Stop' : 'Hear it'} <span class="meta">{clock(clip.to - clip.from)}</span></button>
    {/if}
    {#if saved}
      {#if clip.text}<blockquote class="passage-words">{clip.text}</blockquote>{/if}
      {#if clip.thought}<p class="body sheet-section">{clip.thought}</p>{/if}
      <button type="button" class="lib-btn lib-btn-primary wide" onclick={() => finish(() => void oncopy(clip))}>Copy for Claude</button>
      {#if book.tracks.length}<button type="button" class="lib-btn wide" onclick={() => finish(ongo)}>Go to it in the book</button>{/if}
      <button type="button" class="lib-btn lib-btn-quiet wide" onclick={() => finish(onremove)}>Remove from this {device}</button>
      <p class="meta center">The note sent to the vault stays.</p>
    {:else}
      {#if words === 'offer'}
        <div class="offer">
          <p class="body">Library can write down what was said. That needs one download of {megabytes(SPEECH_BYTES)}, so use Wi-Fi. After that it works offline, and the sound never leaves this {device}.</p>
          <button type="button" class="lib-btn" onclick={write} disabled={!sound}>Download and write it down</button>
        </div>
      {:else if words === 'done'}
        <label class="field">
          <span class="label">What was said <span class="meta">(put right any names)</span></span>
          <textarea class="heard" bind:value={text} rows="6"></textarea>
        </label>
      {:else}
        <div class="offer">
          <p class="body" role="status">{words === 'getting' ? `Getting what writes down speech, ${percent(got)}` : 'Writing down what was said…'}</p>
          <progress value={words === 'getting' ? got : undefined} aria-label={words === 'getting' ? 'Downloading' : 'Writing down what was said'}></progress>
        </div>
      {/if}
      {#if trouble}<p class="notice" role="alert">{trouble}</p>{/if}
      <label class="field">
        <span class="label">A thought <span class="meta">(optional)</span></span>
        <textarea bind:value={thought} rows="2"></textarea>
      </label>
      <button type="submit" class="lib-btn lib-btn-primary wide" disabled={words === 'getting' || words === 'writing' || !(finished.text || finished.thought)}>Send to the vault</button>
      <div class="two">
        <button type="button" class="lib-btn" disabled={!finished.text} onclick={async () => (copied = await oncopy(finished))}>{copied ? 'Copied' : 'Copy for Claude'}</button>
        <button type="button" class="lib-btn lib-btn-quiet" onclick={() => dialog?.close()}>Cancel</button>
      </div>
      <p class="meta center">Claude files the words at the start of your next session. The sound stays on this {device}.</p>
    {/if}
  </form>
</dialog>
