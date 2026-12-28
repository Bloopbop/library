<script lang="ts">
  import { whereHeard } from '../audiobook/clips';
  import type { Audiobook, Chapter, Clip } from '../audiobook/types';
  import { clock, lasting } from '../lib/format';

  let {
    book,
    current,
    ongo,
    onclip,
    onclose,
  }: {
    book: Audiobook;
    current?: Chapter;
    ongo: (seconds: number) => void;
    onclip: (clip: Clip) => void;
    onclose: () => void;
  } = $props();

  let dialog = $state<HTMLDialogElement>();
  $effect(() => dialog?.showModal());

  const clips = $derived([...book.clips].sort((a, b) => a.from - b.from));
  const lengths = $derived(book.chapters.map((c, i) => (book.chapters[i + 1]?.at ?? book.seconds) - c.at));
</script>

<dialog class="sheet" bind:this={dialog} {onclose} aria-labelledby="chapters-heading">
  <div class="lib-sheet">
    <h2 id="chapters-heading" class="t-m">Audiobook</h2>
    <p class="meta">{lasting(book.seconds)} in all</p>
    {#if clips.length}
      <h3 class="label sheet-section">Your passages</h3>
      <ul class="rows" data-testid="clips">
        {#each clips as clip (clip.id)}
          <li><button type="button" onclick={() => onclip(clip)}><span class="two-lines">{clip.text || clip.thought}</span><span class="meta">{whereHeard(clip)}</span></button></li>
        {/each}
      </ul>
    {/if}
    {#if book.chapters.length}
      <h3 class="label sheet-section">Chapters</h3>
      <ul class="rows" data-testid="chapters">
        {#each book.chapters as chapter, i (i)}
          <li>
            <button type="button" class="between" aria-current={chapter === current} onclick={() => (dialog?.close(), ongo(chapter.at))}><span>{chapter.title}</span><span class="meta">{clock(lengths[i])}</span></button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="body sheet-section">Its files don't say where the chapters are.</p>
    {/if}
    <button type="button" class="lib-btn lib-btn-quiet wide" onclick={() => dialog?.close()}>Close</button>
  </div>
</dialog>
