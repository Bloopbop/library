<script lang="ts">
  import { untrack } from 'svelte';

  // A page's words, to choose a passage from: a tap on its first word, then on its last.
  let { page, onuse, oncancel }: { page: string; onuse: (words: string) => void; oncancel: () => void } = $props();

  const paragraphs = untrack(() => {
    let at = 0;
    return page.split('\n\n').map((paragraph) => paragraph.split(' ').map((word) => ({ word, at: at++ })));
  });
  let from = $state(-1);
  let to = $state(-1);

  function tap(at: number) {
    if (from < 0) from = to = at;
    else if (at < from) from = at;
    else to = at;
  }
  const chosen = $derived(
    paragraphs
      .map((words) => words.filter(({ at }) => at >= from && at <= to).map(({ word }) => word).join(' '))
      .filter(Boolean)
      .join('\n\n'),
  );
</script>

<p class="body sheet-section" id="pick-how">{from < 0 ? 'Tap the first word of the passage.' : from === to ? 'Now tap its last word.' : 'Tap another word to change where it ends.'}</p>
<div class="pick" role="group" aria-labelledby="pick-how" data-testid="pick">
  {#each paragraphs as words, i (i)}
    <p>
      {#each words as { word, at } (at)}<button type="button" tabindex="-1" aria-pressed={at >= from && at <= to} onclick={() => tap(at)}>{word}</button>{' '}{/each}
    </p>
  {/each}
</div>
<button type="button" class="lib-btn lib-btn-primary wide" onclick={() => onuse(chosen || page)}>{chosen ? 'Use these words' : 'Use the whole page'}</button>
<div class="two">
  <button type="button" class="lib-btn" disabled={from < 0} onclick={() => (from = to = -1)}>Start again</button>
  <button type="button" class="lib-btn lib-btn-quiet" onclick={oncancel}>Cancel</button>
</div>
