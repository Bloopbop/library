<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { fromFile, fromText, type Arrival } from '../lib/arrivals';
  import { device } from '../lib/device';
  import { megabytes, refOf } from '../lib/format';
  import { forClaude, passageNote, percent, tidy } from '../lib/passages';
  import { app, message, type Adding } from '../lib/state.svelte';
  import { canReadPhotos, PRINT_BYTES } from '../photo/model';
  import { readPhoto } from '../photo/read';
  import Icon from './Icon.svelte';
  import PickWords from './PickWords.svelte';

  // A passage from outside the app: a paper book, a loan or another app. Its words are typed,
  // pasted, shared, or read from a photo of the page.
  let { adding }: { adding: Adding } = $props();
  // App.svelte keys the sheet on its request, so read it once.
  const { book, from } = untrack(() => adding);

  let dialog = $state<HTMLDialogElement>();
  let heading = $state<HTMLElement>();
  let picker = $state<HTMLInputElement>();
  let words = $state(from?.words ?? '');
  let where = $state(from?.where ?? '');
  let thought = $state('');
  /** "offer" when what reads photos has to be downloaded first; "choose" when the page has been read. */
  let photo = $state<'none' | 'offer' | 'getting' | 'reading' | 'choose'>('none');
  let done = $state(0);
  let picture: Blob | undefined;
  let page = $state('');
  let trouble = $state('');
  let copied = $state(false);
  const closed = new AbortController();

  const text = $derived(tidy(words));

  onMount(() => {
    dialog?.showModal();
    heading?.focus(); // So the keyboard stays down until a field is tapped.
    if (from) take(from);
    return () => closed.abort();
  });

  function take(arrival: Arrival) {
    trouble = '';
    if (arrival.libby) return void (app.adding = { book, from: arrival });
    if (arrival.photo) return void look(arrival.photo);
    if (arrival.words && arrival.words !== text) add(arrival.words);
    if (arrival.where) where ||= arrival.where;
  }

  /** Adds words after those already there. A passage can run over a page, in the middle of a sentence. */
  function add(more: string) {
    const before = words.trim();
    const ended = !before || /[.!?…"”’')\]]$/.test(before);
    words = before ? `${before}${ended ? '\n\n' : ' '}${more}` : more;
  }

  async function paste() {
    try {
      const text = await navigator.clipboard.readText().catch(() => {
        throw new Error(`The ${device} didn't allow pasting. Hold a finger on the box below and choose Paste.`);
      });
      const arrival = fromText(text);
      if (!Object.keys(arrival).length) trouble = 'There are no words to paste.';
      else take(arrival);
    } catch (error) {
      trouble = message(error);
    }
  }

  async function choose(files: FileList | null) {
    const file = files?.[0];
    if (picker) picker.value = ''; // So the same photo can be chosen again.
    if (!file) return;
    try {
      take(await fromFile(file));
    } catch (error) {
      trouble = message(error);
    }
  }

  async function look(taken: Blob) {
    picture = taken;
    if (await canReadPhotos()) await read();
    else photo = 'offer';
  }

  async function read() {
    if (!picture) return;
    trouble = '';
    photo = 'getting';
    done = 0;
    try {
      page = await readPhoto(picture, (doing, fraction) => ((photo = doing), (done = fraction)), closed.signal);
      photo = page ? 'choose' : 'none';
      if (!page) trouble = 'No words were found in that photo. Try again closer, in good light, with the page flat.';
    } catch (error) {
      if (closed.signal.aborted) return;
      trouble = message(error);
      photo = (await canReadPhotos()) ? 'none' : 'offer';
    }
  }

  async function save() {
    dialog?.close();
    app.adding = null;
    await app.act('note', refOf(book), { body: passageNote({ text, thought }), ...(where.trim() ? { progress: where.trim() } : {}) }, { said: 'Passage saved' });
  }
  async function copy() {
    copied = await app.copy(forClaude({ text, thought, where: where.trim() }, { ...refOf(book), finished: book.shelf === 'read' }));
  }
</script>

<dialog class="sheet" bind:this={dialog} onclose={() => (app.adding = null)} aria-labelledby="add-heading">
  <form class="lib-sheet" onsubmit={(event) => (event.preventDefault(), void save())} data-testid="add-passage">
    <h2 id="add-heading" class="t-m" tabindex="-1" bind:this={heading}>{photo === 'choose' ? 'Choose the passage' : 'Save a passage'}</h2>
    <p class="meta">{book.title}{#if book.author}{' '}· {book.author}{/if}</p>
    <input bind:this={picker} type="file" hidden accept="image/*" onchange={(e) => choose(e.currentTarget.files)} data-testid="photo-file" />

    {#if photo === 'choose'}
      <PickWords {page} onuse={(chosen) => (add(chosen), (photo = 'none'))} oncancel={() => (photo = 'none')} />
    {:else if photo === 'offer'}
      <div class="offer">
        <p class="body">Library can read the words in a photo. That needs one download of {megabytes(PRINT_BYTES)}, so use Wi-Fi. After that it works offline, and the photo never leaves this {device}.</p>
        {#if trouble}<p class="notice" role="alert">{trouble}</p>{/if}
      </div>
      <button type="button" class="lib-btn lib-btn-primary wide" onclick={read}>Download and read it</button>
      <button type="button" class="lib-btn lib-btn-quiet wide" onclick={() => ((photo = 'none'), (trouble = ''))}>Not now</button>
    {:else if photo === 'none'}
      <div class="two sheet-section">
        <button type="button" class="lib-btn" onclick={() => picker?.click()}><Icon name="camera" /> Take a photo</button>
        <button type="button" class="lib-btn" onclick={paste}><Icon name="paste" /> Paste</button>
      </div>
      {#if trouble}<p class="notice sheet-section" role="alert">{trouble}</p>{/if}
      <label class="field">
        <span class="label">The words</span>
        <textarea class="heard" bind:value={words} rows={words ? 6 : 3} placeholder="Type, paste or take a photo"></textarea>
      </label>
      <label class="field">
        <span class="label">Where it is <span class="meta">(optional)</span></span>
        <input type="text" bind:value={where} placeholder="page 112" autocomplete="off" />
      </label>
      <label class="field">
        <span class="label">A thought <span class="meta">(optional)</span></span>
        <textarea bind:value={thought} rows="2"></textarea>
      </label>
      <button type="submit" class="lib-btn lib-btn-primary wide" disabled={!text && !thought.trim()}>Send to the vault</button>
      <div class="two">
        <button type="button" class="lib-btn" disabled={!text} onclick={copy}>{copied ? 'Copied' : 'Copy for Claude'}</button>
        <button type="button" class="lib-btn lib-btn-quiet" onclick={() => dialog?.close()}>Cancel</button>
      </div>
      <p class="meta center">Claude files it at the start of your next session. A photo isn't kept.</p>
    {:else}
      <div class="offer">
        <p class="body" role="status">{photo === 'getting' ? `Getting what reads photos, ${percent(done)}` : 'Reading the page…'}</p>
        <progress value={photo === 'getting' || done ? done : undefined} aria-label={photo === 'getting' ? 'Downloading' : 'Reading the page'}></progress>
      </div>
      <button type="button" class="lib-btn lib-btn-quiet wide" onclick={() => dialog?.close()}>Cancel</button>
    {/if}
  </form>
</dialog>
