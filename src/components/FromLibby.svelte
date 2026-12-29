<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { fromFile, fromText, type Arrival } from '../lib/arrivals';
  import { device } from '../lib/device';
  import { plural, refOf } from '../lib/format';
  import { libbyNote, marksText, newSince } from '../lib/libby';
  import { forClaude, whereIn } from '../lib/passages';
  import { titleKey } from '../lib/slug';
  import { app, message, type Adding } from '../lib/state.svelte';
  import Icon from './Icon.svelte';

  // Highlights and notes from a library loan, as Libby exports them: one note for Claude with all the new ones.
  let { adding }: { adding: Adding } = $props();
  const { book, from } = untrack(() => adding);

  let dialog = $state<HTMLDialogElement>();
  let heading = $state<HTMLElement>();
  let picker = $state<HTMLInputElement>();
  let found = $state.raw(from?.libby);
  let again = $state(false);
  let trouble = $state('');
  let copied = $state(false);

  const sent = app.prefs.libby?.[book.slug] ?? 0;
  const fresh = $derived(newSince(found?.marks ?? [], sent));
  const marks = $derived(again ? (found?.marks ?? []) : fresh);
  const before = $derived((found?.marks.length ?? 0) - fresh.length);

  onMount(() => {
    dialog?.showModal();
    heading?.focus();
  });

  async function take(arriving: () => Promise<Arrival>) {
    trouble = '';
    try {
      found = (await arriving()).libby;
      if (!found) trouble = "That isn't what Libby exports as JSON.";
    } catch (error) {
      trouble = message(error);
    }
  }
  function paste() {
    void take(async () => {
      const text = await navigator.clipboard.readText().catch(() => {
        throw new Error(`The ${device} didn't allow pasting. Choose the file instead.`);
      });
      return fromText(text);
    });
  }
  function choose(files: FileList | null) {
    const file = files?.[0];
    if (picker) picker.value = '';
    if (file) void take(() => fromFile(file));
  }

  async function save() {
    if (!found) return;
    const note = libbyNote(found, marks);
    const was = app.prefs.libby;
    dialog?.close();
    app.adding = null;
    await app.setPrefs({ libby: { ...was, [book.slug]: Math.max(sent, ...marks.map((m) => m.at)) } });
    // Taken back, they count as new again.
    const undone = () => void app.setPrefs({ libby: { ...app.prefs.libby, [book.slug]: sent } });
    await app.act('note', refOf(book), note, { said: `${plural(marks.length, 'highlight')} saved`, undone });
  }
  async function copy() {
    const words = { text: '', thought: marksText(marks), where: `${plural(marks.length, 'highlight')} from Libby` };
    copied = await app.copy(forClaude(words, { ...refOf(book), finished: book.shelf === 'read' }));
  }
</script>

<dialog class="sheet" bind:this={dialog} onclose={() => (app.adding = null)} aria-labelledby="libby-heading">
  <form class="lib-sheet" onsubmit={(event) => (event.preventDefault(), void save())} data-testid="from-libby">
    <h2 id="libby-heading" class="t-m" tabindex="-1" bind:this={heading}>Highlights from Libby</h2>
    <p class="meta">{book.title}{#if book.author}{' '}· {book.author}{/if}</p>
    <input bind:this={picker} type="file" hidden accept="application/json,.json,text/plain" onchange={(e) => choose(e.currentTarget.files)} data-testid="libby-file" />

    {#if found}
      {#if titleKey(found.title) !== titleKey(book.title)}<p class="notice sheet-section" role="alert">Libby says these are from {found.title}.</p>{/if}
      {#if marks.length}
        <ul class="marks" data-testid="marks">
          {#each marks as mark, i (i)}
            <li>
              <p class="meta">{whereIn(mark)}</p>
              {#if mark.text}<blockquote>{mark.text}</blockquote>{/if}
              {#if mark.thought}<p class="body">{mark.thought}</p>{/if}
            </li>
          {/each}
        </ul>
      {:else}
        <p class="body sheet-section">{before ? 'Nothing new since you last brought them in.' : 'There are no highlights or notes in it.'}</p>
      {/if}
      {#if before && !again}
        <p class="meta file-line libby-before"><span>{plural(before, 'highlight')} sent before {before === 1 ? 'is' : 'are'} left out.</span> <button type="button" class="linkish" onclick={() => (again = true)}>Bring {before === 1 ? 'it' : 'them'} again</button></p>
      {/if}
      <button type="submit" class="lib-btn lib-btn-primary wide" disabled={!marks.length}>Send {marks.length || ''} to the vault</button>
      <div class="two">
        <button type="button" class="lib-btn" disabled={!marks.length} onclick={copy}>{copied ? 'Copied' : 'Copy for Claude'}</button>
        <button type="button" class="lib-btn lib-btn-quiet" onclick={() => dialog?.close()}>Cancel</button>
      </div>
      <p class="meta center">They go as one note, which Claude files at the start of your next session.</p>
    {:else}
      <ol class="steps sheet-section">
        <li>In Libby, find the loan on your shelf and tap Manage Loan, then Reading Journey. For a book you've returned, tap its cover in the catalogue.</li>
        <li>Tap Actions, Export Reading Data, then JSON.</li>
        <li>Save the file that opens, or select all of it and copy it.</li>
      </ol>
      {#if trouble}<p class="notice sheet-section" role="alert">{trouble}</p>{/if}
      <button type="button" class="lib-btn lib-btn-primary wide" onclick={() => picker?.click()}>Choose the file</button>
      <div class="two">
        <button type="button" class="lib-btn" onclick={paste}><Icon name="paste" /> Paste it</button>
        <button type="button" class="lib-btn lib-btn-quiet" onclick={() => dialog?.close()}>Cancel</button>
      </div>
    {/if}
  </form>
</dialog>
