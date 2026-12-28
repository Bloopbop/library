<script lang="ts">
  import type { TocItem } from 'foliate-js/epub.js';
  import { whereIn, type Passage } from '../lib/passages';
  import { app } from '../lib/state.svelte';
  import { DEFAULT_TEXT_SIZE } from '../lib/book-styles';
  import type { PdfBook } from '../pdf/book';

  let {
    toc,
    current,
    passages,
    pdf,
    page,
    ongo,
    onshow,
    onclose,
  }: {
    toc: TocItem[];
    current?: TocItem | null;
    passages: Passage[];
    /** The book, if it's a PDF, and the page of it shown. */
    pdf?: PdfBook;
    page: number;
    ongo: (target: string) => void;
    onshow: (asPages: boolean) => void;
    onclose: () => void;
  } = $props();

  const SIZES = [
    { px: 16, label: 'Small' },
    { px: DEFAULT_TEXT_SIZE, label: 'Medium' },
    { px: 21, label: 'Large' },
    { px: 25, label: 'Largest' },
  ];

  let dialog = $state<HTMLDialogElement>();
  $effect(() => dialog?.showModal());

  const flat = (items: TocItem[], depth = 0): { item: TocItem; depth: number }[] =>
    items.flatMap((item) => [{ item, depth }, ...flat(item.subitems ?? [], depth + 1)]);
  const chapters = $derived(flat(toc).filter(({ item }) => item.href && item.label?.trim()));
  const marked = $derived([...passages].sort((a, b) => a.fraction - b.fraction));

  // svelte-ignore state_referenced_locally: it starts at the page shown, and is then the reader's to change.
  let wanted = $state<number | null>(page);
  const pages = $derived(pdf?.text.pages.length ?? 0);

  function show(asPages: boolean) {
    dialog?.close();
    onshow(asPages);
  }

  function go(target: string) {
    dialog?.close();
    ongo(target);
  }
</script>

<dialog class="sheet" bind:this={dialog} {onclose} aria-labelledby="contents-heading">
  <div class="lib-sheet">
    <h2 id="contents-heading" class="t-m">Contents</h2>
    {#if pdf?.text.parts}
      <h3 class="label sheet-section">Show this PDF as</h3>
      <div class="lib-seg" role="group" aria-label="Show this PDF as">
        <button type="button" aria-pressed={!pdf.asPages} onclick={() => show(false)}>Words</button>
        <button type="button" aria-pressed={pdf.asPages} onclick={() => show(true)}>Printed pages</button>
      </div>
    {/if}
    {#if pdf?.asPages}
      {#if !pdf.text.parts}<p class="meta sheet-section">This PDF is pictures of pages. There are no words in it to select or hear.</p>{/if}
      <form class="go-to" onsubmit={(e) => (e.preventDefault(), wanted && go(`#page-${Math.min(pages, Math.max(1, Math.round(wanted)))}`))}>
        <label class="field">
          <span class="label">Page, 1 to {pages}</span>
          <input type="number" inputmode="numeric" min="1" max={pages} bind:value={wanted} />
        </label>
        <button class="lib-btn">Go to page</button>
      </form>
    {:else}
      <h3 class="label sheet-section">Text size</h3>
      <div class="lib-seg" role="group" aria-label="Text size">
        {#each SIZES as size (size.px)}
          <button type="button" aria-pressed={(app.prefs.textSize ?? DEFAULT_TEXT_SIZE) === size.px} onclick={() => app.setPrefs({ textSize: size.px })}>{size.label}</button>
        {/each}
      </div>
    {/if}
    {#if marked.length}
      <h3 class="label sheet-section">Your passages</h3>
      <ul class="rows" data-testid="passages">
        {#each marked as p (p.cfi)}
          <li><button type="button" onclick={() => go(p.cfi)}><span class="two-lines">{p.text}</span><span class="meta">{whereIn(p)}</span></button></li>
        {/each}
      </ul>
    {/if}
    {#if chapters.length}
      <h3 class="label sheet-section">Chapters</h3>
      <ul class="rows" data-testid="chapters">
        {#each chapters as { item, depth }, i (i)}
          <li><button type="button" style:padding-left="{depth * 20}px" aria-current={item === current} onclick={() => go(item.href!)}>{item.label!.trim()}</button></li>
        {/each}
      </ul>
    {/if}
    <button type="button" class="lib-btn lib-btn-quiet wide" onclick={() => dialog?.close()}>Close</button>
  </div>
</dialog>
