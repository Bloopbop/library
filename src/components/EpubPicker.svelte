<script lang="ts">
  import { epubName } from '../lib/epubs';
  import { app } from '../lib/state.svelte';
  import type { Book } from '../lib/types';

  // For a book whose EPUB isn't named after it, or when the wrong file was matched.
  let { book, current, onclose }: { book: Book; current?: string; onclose: () => void } = $props();

  let dialog = $state<HTMLDialogElement>();
  let filter = $state('');
  $effect(() => dialog?.showModal());

  const all = $derived([...(app.vault?.epubs ?? [])].sort((a, b) => epubName(a.path).localeCompare(epubName(b.path))));
  const shown = $derived(all.filter((e) => e.path.toLowerCase().includes(filter.trim().toLowerCase())));

  async function choose(path: string) {
    await app.chooseEpub(book.slug, path);
    dialog?.close();
  }
</script>

<dialog class="sheet" bind:this={dialog} {onclose} aria-labelledby="picker-heading">
  <div class="lib-sheet">
    <h2 id="picker-heading" class="t-m">Which file is {book.title}?</h2>
    {#if all.length > 8}
      <label class="field">
        <span class="label">Find a file</span>
        <input type="search" bind:value={filter} autocomplete="off" />
      </label>
    {/if}
    <ul class="rows">
      {#each shown as e (e.path)}
        <li><button type="button" aria-current={e.path === current} onclick={() => choose(e.path)}>{epubName(e.path)}</button></li>
      {:else}
        <li class="meta">No file has that in its name.</li>
      {/each}
    </ul>
    <button type="button" class="lib-btn lib-btn-quiet wide" onclick={() => dialog?.close()}>Cancel</button>
  </div>
</dialog>
