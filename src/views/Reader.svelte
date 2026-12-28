<script lang="ts">
  import type { TocItem } from 'foliate-js/epub.js';
  import { Overlayer } from 'foliate-js/overlayer.js';
  import 'foliate-js/view.js';
  import type { Location, View } from 'foliate-js/view.js';
  import { onMount, untrack } from 'svelte';
  import ContentsSheet from '../components/ContentsSheet.svelte';
  import Icon from '../components/Icon.svelte';
  import PassageSheet from '../components/PassageSheet.svelte';
  import { bookStyles } from '../lib/book-styles';
  import { openEpub } from '../lib/epub';
  import { refOf } from '../lib/format';
  import { forClaude, passageNote, percent, tidy, whereIn, type Passage, type Place } from '../lib/passages';
  import { router } from '../lib/router.svelte';
  import { app, message } from '../lib/state.svelte';
  import { reading } from '../lib/store';

  let { slug }: { slug: string } = $props();

  // App.svelte keys the reader on the slug. The book is read once: a sync while reading must not reopen it.
  const book = untrack(() => app.index?.book(slug));
  const epub = book && app.epubOf(book);

  let host = $state<HTMLElement>();
  let view = $state.raw<View>();
  let status = $state('Opening…');
  let failed = $state('');
  let place = $state.raw<Place>({ cfi: '', chapter: '', fraction: 0 });
  /** Where the reader has got to. Not a look at an endnote. */
  let mark = untrack(() => place);
  let chapter = $state.raw<TocItem | null>();
  let passages = $state.raw<Passage[]>([]);
  /** Words selected on the page now. */
  let picked = $state.raw<Passage | null>(null);
  let sheet = $state.raw<{ name: 'contents' } | { name: 'passage'; passage: Passage; saved: boolean } | null>(null);
  /** The page left by following a link, such as a note's number, and how many pages have been turned since. */
  let left = $state.raw<{ cfi: string; turns: number } | null>(null);

  onMount(() => {
    let closed = false;
    void open(() => closed);
    const dark = matchMedia('(prefers-color-scheme: dark)');
    dark.addEventListener('change', restyle);
    window.addEventListener('keydown', onkey);
    return () => {
      closed = true;
      dark.removeEventListener('change', restyle);
      window.removeEventListener('keydown', onkey);
      close();
    };
  });

  function close() {
    const { book: opened } = view ?? {};
    try {
      view?.close();
    } catch {
      // Nothing had been shown yet.
    }
    view?.remove();
    opened?.destroy();
    view = undefined;
  }

  async function open(closed: () => boolean) {
    failed = '';
    status = 'Opening…';
    try {
      if (!book || !epub) throw new Error("There's no EPUB for this book in the vault's raw folder.");
      const file = await app.openEpub(epub, (part) => (status = `Fetching the book from the vault… ${percent(part)}`));
      status = 'Opening…';
      const opened = await openEpub(file);
      const saved = await reading.get(slug);
      if (closed()) return opened.destroy();
      passages = saved?.passages ?? [];
      const next = document.createElement('foliate-view') as View;
      next.addEventListener('relocate', (e) => moved((e as CustomEvent<Location>).detail));
      next.addEventListener('load', (e) => watch((e as CustomEvent<{ doc: Document; index: number }>).detail));
      next.addEventListener('create-overlay', () => passages.forEach((p) => void next.addAnnotation({ value: p.cfi })));
      next.addEventListener('draw-annotation', (e) => (e as CustomEvent).detail.draw(Overlayer.highlight, { color: 'var(--accent)' }));
      next.addEventListener('show-annotation', (e) => {
        const passage = passages.find((p) => p.cfi === (e as CustomEvent<{ value: string }>).detail.value);
        if (passage) sheet = { name: 'passage', passage, saved: true };
      });
      next.addEventListener('link', () => (left ??= { cfi: place.cfi, turns: 0 }));
      next.addEventListener('external-link', (e) => {
        // Opened here, not by foliate-js, so a book can't hand over a javascript: address.
        e.preventDefault();
        const { href } = (e as CustomEvent<{ href: string }>).detail;
        if (/^(https?|mailto):/i.test(href)) window.open(href, '_blank', 'noopener,noreferrer');
      });
      host?.append(next);
      view = next;
      await next.open(opened);
      next.renderer.setAttribute('margin', '12px');
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) next.renderer.setAttribute('animated', '');
      restyle();
      await next.init({ lastLocation: saved?.cfi || undefined });
      // A saved place may not exist in a replaced file: go about as far in as it was.
      if (!next.lastLocation) await next.goToFraction(saved?.fraction ?? 0);
      if (!next.lastLocation) throw new Error("The book's pages couldn't be shown.");
      status = '';
    } catch (error) {
      if (closed()) return;
      close();
      failed = message(error);
    }
  }

  function restyle() {
    view?.renderer?.setStyles?.(bookStyles(app.prefs.textSize));
  }
  $effect(() => {
    void [app.prefs.theme, app.prefs.textSize];
    untrack(restyle);
  });

  function moved({ cfi, fraction, tocItem }: Location) {
    chapter = tocItem;
    place = { cfi, fraction, chapter: tocItem?.label?.trim() ?? '' };
    if (left) return;
    mark = place;
    void keep();
  }

  function keep() {
    return reading.put({ slug, ...mark, passages });
  }

  /** Listens for taps and selected words on a page of the book. */
  function watch({ doc, index }: { doc: Document; index: number }) {
    let settling = 0;
    doc.addEventListener('selectionchange', () => {
      clearTimeout(settling);
      const selection = doc.getSelection();
      const text = selection && !selection.isCollapsed ? tidy(selection.toString()) : '';
      // Letting go waits longer: a tap on Save can end the selection before the tap arrives.
      settling = window.setTimeout(
        () => {
          if (!view || !text || !selection?.rangeCount) return void (picked = null);
          const range = selection.getRangeAt(0);
          const label = view.getProgressOf(index, range).tocItem?.label?.trim();
          picked = { cfi: view.getCFI(index, range), text, thought: '', chapter: label ?? place.chapter, fraction: place.fraction };
        },
        text ? 150 : 400,
      );
    });
    doc.addEventListener('keydown', onkey);
    doc.addEventListener('click', (e) => {
      if (e.defaultPrevented || picked || view?.isFixedLayout) return;
      // The page's frame is as wide as its whole chapter, so measure from the screen's edge.
      const x = (doc.defaultView?.frameElement?.getBoundingClientRect().left ?? 0) + e.clientX;
      const across = x / window.innerWidth;
      // A tap on a highlight opens it, and is reported just after this.
      setTimeout(() => {
        if (sheet) return;
        if (across < 0.3) turn('Left');
        else if (across > 0.7) turn('Right');
      });
    });
  }

  function onkey(e: KeyboardEvent) {
    if (sheet || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === 'ArrowLeft') turn('Left');
    if (e.key === 'ArrowRight') turn('Right');
  }

  function turn(way: 'Left' | 'Right') {
    if (left) left = left.turns >= 2 ? null : { ...left, turns: left.turns + 1 };
    void view?.[`go${way}`]();
  }

  function go(target: string) {
    left = null;
    void view?.goTo(target);
  }

  function letGo() {
    view?.deselect();
    picked = null;
  }

  async function save(passage: Passage, thought: string) {
    if (!book) return;
    const saved = { ...passage, thought: thought.trim() };
    passages = [...passages.filter((p) => p.cfi !== saved.cfi), saved];
    void view?.addAnnotation({ value: saved.cfi });
    letGo();
    await keep();
    await app.act('note', refOf(book), { body: passageNote(saved), progress: whereIn(saved) }, { said: 'Passage saved', undone: () => void remove(saved) });
  }

  async function remove(passage: Passage) {
    passages = passages.filter((p) => p.cfi !== passage.cfi);
    void view?.deleteAnnotation({ value: passage.cfi });
    // Undo can come after the reader has closed, so what was kept is read again rather than written over.
    const kept = await reading.get(slug);
    if (kept) await reading.put({ ...kept, passages: kept.passages.filter((p) => p.cfi !== passage.cfi) });
  }

  async function copy(passage: Passage) {
    if (!book) return;
    try {
      await navigator.clipboard.writeText(forClaude(passage, { ...refOf(book), finished: book.shelf === 'read' }));
      app.say('Copied. Paste it into a chat with Claude.');
    } catch {
      app.say("The phone didn't allow copying. Try again.");
    }
    letGo();
  }
</script>

<div class="reader" data-testid="reader">
  <header class="reader-top">
    <button class="ibtn" onclick={() => router.back({ name: 'book', slug })} aria-label="Close the book"><Icon name="back" /></button>
    <h1 class="label clip">{book?.title ?? 'Book'}</h1>
    <button class="ibtn" onclick={() => (sheet = { name: 'contents' })} disabled={!!status} aria-label="Contents and text size"><Icon name="contents" /></button>
  </header>

  <div class="reader-page" bind:this={host}>
    {#if failed}
      <div class="reader-status" role="alert">
        <p class="body">{failed}</p>
        {#if epub}<button class="lib-btn" onclick={() => open(() => false)}>Try again</button>{/if}
      </div>
    {:else if status}
      <div class="reader-status" role="status"><p class="body">{status}</p></div>
    {/if}
  </div>

  <footer class="reader-foot">
    {#if picked}
      {@const passage = picked}
      <button class="lib-btn lib-btn-primary" onclick={() => (sheet = { name: 'passage', passage, saved: false })}>Save passage</button>
      <button class="lib-btn" onclick={() => copy(passage)}><Icon name="copy" /> Copy for Claude</button>
    {:else if !status && !failed}
      <button class="ibtn" onclick={() => turn('Left')} aria-label="Previous page"><Icon name="prev" /></button>
      {#if left}
        <button class="lib-btn" onclick={() => go(left!.cfi)}>Back to your page</button>
      {:else}
        <p class="where meta clip" data-testid="where">{whereIn(place)}</p>
      {/if}
      <button class="ibtn" onclick={() => turn('Right')} aria-label="Next page"><Icon name="next" /></button>
    {/if}
  </footer>
</div>

{#if sheet?.name === 'contents' && view}
  <ContentsSheet toc={view.book.toc ?? []} current={chapter} {passages} ongo={go} onclose={() => (sheet = null)} />
{:else if sheet?.name === 'passage'}
  {@const { passage, saved } = sheet}
  <PassageSheet {passage} {saved} onsave={(thought) => save(passage, thought)} oncopy={() => copy(passage)} onremove={() => remove(passage)} onclose={() => (sheet = null)} />
{/if}
