<script lang="ts">
  import type { TocItem } from 'foliate-js/epub.js';
  import { Overlayer } from 'foliate-js/overlayer.js';
  import 'foliate-js/view.js';
  import type { Location, View } from 'foliate-js/view.js';
  import { onMount, untrack } from 'svelte';
  import ContentsSheet from '../components/ContentsSheet.svelte';
  import Icon from '../components/Icon.svelte';
  import ListenSheet from '../components/ListenSheet.svelte';
  import PageTouch, { isHeard } from '../components/PageTouch.svelte';
  import PassageSheet from '../components/PassageSheet.svelte';
  import { bookStyles } from '../lib/book-styles';
  import { device } from '../lib/device';
  import { isPdf } from '../lib/book-files';
  import { openEpub } from '../lib/epub';
  import { refOf } from '../lib/format';
  import { forClaude, passageNote, percent, tidy, whereIn, type Passage, type Place } from '../lib/passages';
  import { router } from '../lib/router.svelte';
  import { app, message } from '../lib/state.svelte';
  import { copies, reading, type Reading } from '../lib/store';
  import { allowSound } from '../narrator/allow';
  import { narratorFiles } from '../narrator/files';
  import { cannotListen, Listening } from '../narrator/listening.svelte';
  import { BookScript, pointIn, type Line } from '../narrator/script';
  import { MODEL, voiceOf } from '../narrator/voices';
  import { openPdf, type PdfBook } from '../pdf/book';

  let { slug }: { slug: string } = $props();

  // App.svelte keys the reader on the slug. The book is read once: a sync while reading must not reopen it.
  const book = untrack(() => app.index?.book(slug));
  const file = book && app.fileOf(book);

  let host = $state<HTMLElement>();
  let view = $state.raw<View>();
  /** The book, if it's a PDF, and the page of it shown. */
  let pdf = $state.raw<PdfBook>();
  let page = $state(1);
  /** The last page of it shown, as an iPad held sideways shows two. */
  let lastPage = $state(1);
  let status = $state('Opening…');
  let failed = $state('');
  let place = $state.raw<Place>({ cfi: '', chapter: '', fraction: 0 });
  /** Where the reader, or the voice, has got to. Not a look at an endnote. */
  let mark = untrack(() => place);
  let chapter = $state.raw<TocItem | null>();
  let passages = $state.raw<Passage[]>([]);
  /** Words selected on the page now. */
  let picked = $state.raw<Passage | null>(null);
  /** Whether taps and selected words in the page are heard. If not, a layer over it finds them: PageTouch. */
  let heard = $state(true);
  let sheet = $state.raw<{ name: 'contents' } | { name: 'passage'; passage: Passage; saved: boolean } | { name: 'listen'; start: boolean } | null>(null);
  /** The page left by following a link, such as a note's number, and how many pages have been turned since. */
  let left = $state.raw<{ cfi: string; turns: number } | null>(null);

  /** The narrator, while it's reading. */
  let listening = $state.raw<Listening>();
  /** Who reads this book and how fast, and whether a PDF is shown as its pages, if chosen for it. */
  let choice = $state.raw<Pick<Reading, 'narrator' | 'speed' | 'asPages'>>({});
  const voice = $derived(voiceOf(choice.narrator ?? app.prefs.narrator));
  const speed = $derived(choice.speed ?? app.prefs.speed ?? 1);
  /** Whether the pages turn with the voice. Turning one away from it stops that, until the voice gets there. */
  let following = $state(true);
  /** The line being read, and its words on the page shown. */
  let spoken: { line: Line; doc: Document; range: Range } | null = null;
  let steering = false;
  /** Between a tap on Listen and the narrator's start: a second tap mustn't start a second voice. */
  let starting = false;

  /** Tells an opening still under way that the book has been closed. */
  let leave = () => {};

  onMount(() => {
    let closed = false;
    leave = () => (closed = true);
    void open(() => closed);
    const dark = matchMedia('(prefers-color-scheme: dark)');
    dark.addEventListener('change', restyle);
    window.addEventListener('keydown', onkey);
    return () => {
      leave();
      dark.removeEventListener('change', restyle);
      window.removeEventListener('keydown', onkey);
      app.listenNext = false; // Asked for in this book, not the next.
      close();
    };
  });

  function close() {
    stopListening();
    const { book: opened } = view ?? {};
    try {
      view?.close();
    } catch {
      // Nothing had been shown yet.
    }
    view?.remove();
    opened?.destroy();
    view = pdf = undefined;
  }

  /** Opens the book where it was left, or `at` an address in it. */
  async function open(closed: () => boolean, at?: string) {
    failed = '';
    status = 'Opening…';
    try {
      if (!book || !file) throw new Error("There's no file for this book in the vault's raw folder.");
      const copy = await app.fetchBook(file, (part) => (status = `Fetching the book from the vault… ${percent(part)}`));
      status = 'Opening…';
      const saved = await reading.get(slug);
      if (closed()) return;
      const progress = (part: number) => {
        status = `Finding the words in this PDF, once… ${percent(part)}`;
        return !closed();
      };
      const opened = isPdf(file.path) ? await openPdf(copy.file, { known: copy.pdf, asPages: saved?.asPages, progress }) : await openEpub(copy.file);
      if (closed()) return opened.destroy();
      if ('asPages' in opened) {
        pdf = opened as PdfBook;
        // A phone too full to keep this looks through the PDF again next time.
        if (copy.pdf !== pdf.text) void copies.put({ ...copy, pdf: pdf.text }).catch(() => {});
      }
      passages = saved?.passages ?? [];
      choice = { narrator: saved?.narrator, speed: saved?.speed, asPages: saved?.asPages };
      if (saved) mark = { cfi: saved.cfi, chapter: saved.chapter, fraction: saved.fraction };
      const next = document.createElement('foliate-view') as View;
      next.addEventListener('relocate', (e) => moved((e as CustomEvent<Location>).detail));
      next.addEventListener('load', (e) => watch((e as CustomEvent<{ doc: Document; index: number }>).detail));
      // Passages are places in the words, so a PDF's printed pages can't show them.
      if (!pdf?.asPages) next.addEventListener('create-overlay', () => passages.forEach((p) => void next.addAnnotation({ value: p.cfi })));
      next.addEventListener('draw-annotation', (e) => {
        const { draw, annotation, range } = (e as CustomEvent<{ draw: (...how: unknown[]) => void; annotation: { value: string }; range: Range }>).detail;
        // In a file that has since been replaced, other words may be there.
        const bare = (text = '') => text.replace(/\s+/g, '');
        if (bare(range.toString()) === bare(passages.find((p) => p.cfi === annotation.value)?.text)) draw(Overlayer.highlight, { color: 'var(--accent)' });
      });
      next.addEventListener('show-annotation', (e) => {
        const passage = passages.find((p) => p.cfi === (e as CustomEvent<{ value: string }>).detail.value);
        if (passage) sheet = { name: 'passage', passage, saved: true };
      });
      next.addEventListener('link', () => {
        left ??= { cfi: place.cfi, turns: 0 };
        following = false;
      });
      next.addEventListener('external-link', (e) => {
        // Opened here, not by foliate-js, so a book can't hand over a javascript: address.
        e.preventDefault();
        const { href } = (e as CustomEvent<{ href: string }>).detail;
        if (/^(https?|mailto):/i.test(href)) window.open(href, '_blank', 'noopener,noreferrer');
      });
      host?.append(next);
      view = next;
      await next.open(opened);
      next.renderer.addEventListener('relocate', (e) => {
        if ((e as CustomEvent<{ reason: string }>).detail.reason === 'snap') following = false; // A swipe.
      });
      next.renderer.setAttribute('margin', '12px');
      if (pdf?.asPages) next.renderer.setAttribute('gap', '3%');
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) next.renderer.setAttribute('animated', '');
      restyle();
      // Another file for the same book has other places: go about as far in as it was.
      const same = !saved?.file || saved.file === file.path;
      await next.init({ lastLocation: at || (same && saved?.cfi) || (saved?.fraction ? { fraction: saved.fraction } : undefined) });
      if (!next.lastLocation) await next.goToFraction(saved?.fraction ?? 0);
      if (!next.lastLocation) throw new Error("The book's pages couldn't be shown.");
      status = '';
      if (app.listenNext) void listen();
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

  function moved({ cfi, fraction, tocItem, range }: Location) {
    chapter = tocItem;
    if (pdf && range) {
      [page, lastPage] = pdf.pagesIn(range);
      if (pdf.asPages) cfi = `#page-${page}`;
      void pdf.showNear(range.startContainer.ownerDocument!, page);
    }
    if (!heard) picked = null; // Marked where they were on the page before it moved.
    place = { cfi, fraction, chapter: tocItem?.label?.trim() ?? '' };
    if (left || listening) return;
    // The very words the voice stopped at, if they're on this page, rather than its first.
    if (pdf?.asPages || !isWithin(mark.cfi, range)) mark = place;
    void keep();
  }

  function isWithin(cfi: string, page?: Range): boolean {
    const shown = view?.renderer.getContents()[0];
    if (!cfi || !page || !shown) return false;
    try {
      const { index, anchor } = view!.resolveCFI(cfi);
      if (index !== shown.index) return false;
      const { startContainer, startOffset } = anchor(shown.doc);
      return page.comparePoint(startContainer, startOffset) === 0;
    } catch {
      return false; // From a file that has since been replaced.
    }
  }

  /** Shows a PDF as its printed pages, or as its words again, at the same page or `at` an address. */
  async function show(asPages: boolean, at = `#page-${page}`) {
    if (!pdf || pdf.asPages === asPages) return void view?.goTo(at);
    choice = { ...choice, asPages: asPages || undefined };
    // The place kept until now is an address in what was shown until now.
    mark = { ...mark, cfi: '' };
    await keep();
    let left = false;
    leave = () => (left = true);
    close();
    await open(() => left, at);
  }

  function keep() {
    return reading.put({ slug, ...mark, file: file?.path, passages, ...choice });
  }

  // --- The narrator --------------------------------------------------------------

  /** Reads aloud from here, or first offers the download. */
  async function listen(downloading = false) {
    app.listenNext = false;
    if (starting) return;
    starting = true;
    if (!cannotListen()) allowSound();
    try {
      await startListening(downloading);
    } catch (error) {
      app.say(message(error));
    } finally {
      starting = false;
    }
  }

  async function startListening(downloading: boolean) {
    if (pdf?.asPages) {
      if (!pdf.text.parts) return app.say('This PDF is pictures of pages, with no words to read aloud.');
      app.listenNext = true;
      return void show(false);
    }
    const shown = view;
    if (!shown || !book || listening) return;
    const why = cannotListen();
    if (why) return app.say(why);
    if (!downloading && !(await narratorFiles.has(Object.values(MODEL)))) return void (sheet = { name: 'listen', start: true });
    if (view !== shown) return; // The book was closed meanwhile.
    const script = new BookScript(shown.book);
    const { index, anchor } = shown.resolveCFI((left ? place : mark).cfi);
    const first = await script.from(index, anchor);
    if (view !== shown) return;
    if (!first) return app.say("There's nothing to read aloud from here on.");
    left = null;
    following = true;
    listening = new Listening({ script, voice: voice.id, speed, title: book.title, author: book.author, onmove: follow, onend: () => (stopListening(), app.say('The narrator has reached the end of the book.')) });
    void listening.start(first);
  }
  $effect(() => {
    if (!listening?.failed) return;
    app.say(listening.failed);
    untrack(stopListening);
  });

  function stopListening() {
    listening?.close();
    listening = undefined;
    view?.renderer?.getContents()[0]?.overlayer?.remove('voice');
    spoken = null;
  }

  function choose(change: { narrator?: string; speed?: number }) {
    choice = { ...choice, ...change };
    if (change.narrator) listening?.setVoice(change.narrator);
    if (change.speed) listening?.setSpeed(change.speed);
    void keep();
  }

  /** Marks the line being read, keeps it as the place, and turns the page with the voice. */
  function follow(line: Line, fraction: number) {
    if (!view) return;
    const { section, range, part } = line;
    if (line !== spoken?.line) {
      const [from, to] = view.getSectionFractions().slice(section, section + 2);
      mark = { cfi: view.getCFI(section, range), chapter: view.getProgressOf(section, range).tocItem?.label?.trim() ?? '', fraction: from + (to - from) * part };
      void keep();
    }
    if (document.hidden || steering) return; // Caught up with when the screen is back on.
    const words = (doc: Document) => view!.resolveCFI(mark.cfi).anchor(doc);
    const shown = view.renderer.getContents()[0];
    if (shown?.index !== section) {
      if (following) void steer(view.renderer.goTo({ index: section, anchor: (doc) => pointIn(words(doc), fraction) }));
      return;
    }
    if (spoken?.line !== line || spoken.doc !== shown.doc) {
      spoken = { line, doc: shown.doc, range: words(shown.doc) };
      shown.overlayer?.add('voice', spoken.range, Overlayer.underline, { color: 'var(--ink-accent)' });
    }
    const point = pointIn(spoken.range, fraction);
    if (isShown(point)) following = true;
    else if (following && !picked) void steer(view.renderer.scrollToAnchor(point));
  }

  async function steer(turning: Promise<unknown>) {
    steering = true;
    await turning.catch(() => {});
    steering = false;
  }

  function isShown(words: Range): boolean {
    const rect = [...words.getClientRects()].find((r) => r.width > 0);
    const frame = words.startContainer.ownerDocument?.defaultView?.frameElement?.getBoundingClientRect();
    if (!rect || !frame) return true; // Nothing to turn to.
    const x = frame.left + rect.left;
    return x >= 0 && x < window.innerWidth;
  }

  /** Listens for taps and selected words on a page of the book. */
  function watch({ doc, index }: { doc: Document; index: number }) {
    heard = isHeard(doc);
    if (!heard) return void (picked = null);
    let settling = 0;
    doc.addEventListener('selectionchange', () => {
      clearTimeout(settling);
      const selection = doc.getSelection();
      const text = wordsIn(selection);
      // Letting go waits longer: a tap on Save can end the selection before the tap arrives.
      settling = window.setTimeout(
        () => {
          if (text && selection?.rangeCount) pick(index, selection.getRangeAt(0), text);
          else picked = null;
        },
        text ? 150 : 400,
      );
    });
    doc.addEventListener('keydown', onkey);
    doc.addEventListener('click', (e) => {
      if (e.defaultPrevented || picked || view?.isFixedLayout) return;
      // The page's frame is as wide as its whole chapter, so measure from the screen's edge.
      const x = (doc.defaultView?.frameElement?.getBoundingClientRect().left ?? 0) + e.clientX;
      // A tap on a highlight opens it, and is reported just after this.
      setTimeout(() => tapped(x));
    });
  }

  function tapped(x: number) {
    if (sheet) return;
    // Of what is on the screen, if the page has been pinched larger.
    const { offsetLeft, width } = window.visualViewport ?? { offsetLeft: 0, width: window.innerWidth };
    const across = (x - offsetLeft) / width;
    if (across < 0.3) turn('Left');
    else if (across > 0.7) turn('Right');
  }

  function wordsIn(selection: Selection | null): string {
    return selection && !selection.isCollapsed ? tidy(selection.toString()) : '';
  }

  function pick(index: number, range: Range, text: string) {
    if (!view) return;
    const label = view.getProgressOf(index, range).tocItem?.label?.trim();
    picked = { cfi: view.getCFI(index, range), text, thought: '', chapter: label ?? place.chapter, fraction: place.fraction };
  }

  /** Words chosen on the layer over the page. */
  function chose(words: { doc: Document; index: number; range: Range } | null) {
    // Selected for a moment only, as a selection knows where the page breaks its lines and paragraphs.
    const selection = words?.doc.getSelection() ?? null;
    selection?.removeAllRanges();
    if (words) selection?.addRange(words.range);
    const text = wordsIn(selection);
    selection?.removeAllRanges();
    if (words && text) pick(words.index, words.range, text);
    else picked = null;
  }

  function onkey(e: KeyboardEvent) {
    if (sheet || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === 'ArrowLeft') turn('Left');
    if (e.key === 'ArrowRight') turn('Right');
  }

  function turn(way: 'Left' | 'Right') {
    following = false;
    if (left) left = left.turns >= 2 ? null : { ...left, turns: left.turns + 1 };
    void view?.[`go${way}`]();
  }

  function go(target: string) {
    left = null;
    following = false;
    // Passages are places in the words.
    if (pdf?.asPages && target.startsWith('epubcfi')) void show(false, target);
    else void view?.goTo(target);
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
      await navigator.clipboard.writeText(forClaude({ ...passage, where: whereIn(passage) }, { ...refOf(book), finished: book.shelf === 'read' }));
      app.say('Copied. Paste it into a chat with Claude.');
    } catch {
      app.say(`The ${device} didn't allow copying. Try again.`);
    }
    letGo();
  }
</script>

<div class="reader" data-testid="reader">
  <header class="reader-top">
    <button class="ibtn" onclick={() => router.back({ name: 'book', slug })} aria-label="Close the book"><Icon name="back" /></button>
    <h1 class="label clip">{book?.title ?? 'Book'}</h1>
    <button class="ibtn" onclick={() => listen()} disabled={!!status || !!failed || !!listening || view?.isFixedLayout} aria-label="Listen"><Icon name="listen" /></button>
    <button class="ibtn" onclick={() => (sheet = { name: 'contents' })} disabled={!!status} aria-label="Contents and text size"><Icon name="contents" /></button>
  </header>

  <div class="reader-page" bind:this={host}>
    {#if failed}
      <div class="reader-status" role="alert">
        <p class="body">{failed}</p>
        {#if file}<button class="lib-btn" onclick={() => open(() => false)}>Try again</button>{/if}
      </div>
    {:else if status}
      <div class="reader-status" role="status"><p class="body">{status}</p></div>
    {:else if view && !heard}
      <PageTouch {view} chosen={!!picked} printed={pdf?.asPages} onchoose={chose} ontap={tapped} />
    {/if}
  </div>

  <footer class="reader-foot">
    {#if picked}
      {@const passage = picked}
      <button class="lib-btn lib-btn-primary" onclick={() => (sheet = { name: 'passage', passage, saved: false })}>Save passage</button>
      <button class="lib-btn" onclick={() => copy(passage)}><Icon name="copy" /> Copy for Claude</button>
    {:else if listening}
      <button class="ibtn again" onclick={listening.back} disabled={listening.doing !== 'reading'} aria-label="Back 15 seconds"><Icon name="again" size={30} /><span aria-hidden="true">15</span></button>
      <button class="ibtn play" onclick={listening.toggle} aria-label={listening.paused ? 'Play' : 'Pause'}><Icon name={listening.paused ? 'play' : 'pause'} /></button>
      {#if following || listening.doing !== 'reading'}
        <button class="who" onclick={() => (sheet = { name: 'listen', start: false })} aria-label="Change the narrator or speed">
          <span class="label clip">{voice.name}{speed === 1 ? '' : `, ${speed}×`}</span>
          <span class="meta clip" role="status" data-testid="narrator">
            {#if listening.doing === 'getting'}{listening.got > 0 && listening.got < 1 ? `Getting the narrator, ${percent(listening.got)}` : 'Getting ready…'}
            {:else if listening.doing === 'making'}Making the first words…
            {:else}{whereIn(place)}{/if}
          </span>
        </button>
      {:else}
        <button class="lib-btn" onclick={() => (following = true)}>Back to the voice</button>
      {/if}
      <button class="ibtn" onclick={stopListening} aria-label="Stop listening"><Icon name="close" /></button>
    {:else if !status && !failed}
      <button class="ibtn" onclick={() => turn('Left')} aria-label="Previous page"><Icon name="prev" /></button>
      {#if left}
        <button class="lib-btn" onclick={() => go(left!.cfi)}>Back to your page</button>
      {:else}
        <p class="where meta clip" data-testid="where">{pdf?.asPages ? `${lastPage > page ? `Pages ${page} and ${lastPage}` : `Page ${page}`} of ${pdf.text.pages.length}` : whereIn(place)}</p>
      {/if}
      <button class="ibtn" onclick={() => turn('Right')} aria-label="Next page"><Icon name="next" /></button>
    {/if}
  </footer>
</div>

{#if sheet?.name === 'contents' && view}
  <ContentsSheet toc={view.book.toc ?? []} current={chapter} {passages} {pdf} {page} ongo={go} onshow={(asPages) => show(asPages)} onclose={() => (sheet = null)} />
{:else if sheet?.name === 'listen'}
  <ListenSheet voice={voice.id} {speed} onvoice={(narrator) => choose({ narrator })} onspeed={(speed) => choose({ speed })} onstart={sheet.start ? () => listen(true) : undefined} onclose={() => (sheet = null)} />
{:else if sheet?.name === 'passage'}
  {@const { passage, saved } = sheet}
  <PassageSheet {passage} {saved} onsave={(thought) => save(passage, thought)} oncopy={() => copy(passage)} onremove={() => remove(passage)} onclose={() => (sheet = null)} />
{/if}
