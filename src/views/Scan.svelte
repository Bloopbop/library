<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import BookCover from '../components/BookCover.svelte';
  import Icon from '../components/Icon.svelte';
  import WaitingChips from '../components/WaitingChips.svelte';
  import { half, refOf, shortDate } from '../lib/format';
  import { toIsbn13 } from '../lib/isbn';
  import { byIsbn, search, type Found } from '../lib/openlibrary';
  import { canScan, startScanner, type ScanProgress } from '../lib/scanner';
  import { app, message } from '../lib/state.svelte';
  import type { BookRef } from '../lib/types';
  import type { Standing } from '../lib/vault';

  let supported = $state<boolean | null>(null);
  let scanning = $state(false);
  let video = $state<HTMLVideoElement>();
  let stopCamera: (() => void) | null = null;
  let progress = $state.raw<ScanProgress | null>(null);
  let slow = $state(false);
  let slowTimer = 0;

  /** Frames in a row the reader may fail on (about three seconds) before it's called broken. */
  const FAILING = 15;
  /** How long to look before suggesting how to help it, or typing instead. */
  const SLOW_MS = 12_000;

  /** What the camera is doing, in words, while it looks. */
  const looking = $derived.by((): { text: string; problem: boolean } => {
    if (progress && progress.failures >= FAILING)
      return { text: `The barcode reader isn't working on this phone, so type the ISBN below instead. It says: ${progress.error}`, problem: true };
    if (progress?.other) return { text: "That barcode isn't a book's ISBN. On a book it's the one starting 978 or 979.", problem: false };
    if (slow) return { text: 'Nothing read yet. Hold the book steady in good light, a hand\'s width away, or type the ISBN below.', problem: false };
    return { text: 'Looking for a barcode…', problem: false };
  });

  let typed = $state('');
  let busy = $state(false);
  let problem = $state('');
  let results = $state.raw<Found[]>([]);
  let picked = $state.raw<Found | null>(null);

  onMount(async () => {
    supported = await canScan();
  });
  onDestroy(() => {
    stopCamera?.();
    clearTimeout(slowTimer);
  });

  async function scan() {
    reset();
    scanning = true;
    progress = null;
    slow = false;
    await tick();
    try {
      stopCamera = await startScanner(
        video!,
        (isbn) => {
          navigator.vibrate?.(40);
          endScan();
          void lookUp(isbn);
        },
        (p) => (progress = p),
      );
      slowTimer = window.setTimeout(() => (slow = true), SLOW_MS);
    } catch (error) {
      endScan();
      problem =
        error instanceof DOMException && error.name === 'NotAllowedError'
          ? 'The camera is blocked for this app. Allow it in the site settings, or type the ISBN.'
          : `The camera couldn't start: ${message(error)}`;
    }
  }

  function endScan() {
    clearTimeout(slowTimer);
    scanning = false;
    stopCamera = null;
    progress = null;
    slow = false;
  }

  function stop() {
    stopCamera?.();
    endScan();
  }

  function reset() {
    problem = '';
    results = [];
    picked = null;
  }

  async function lookUp(isbn: string) {
    reset();
    busy = true;
    try {
      const found = await byIsbn(isbn);
      if (found) picked = found;
      else problem = `Open Library doesn't know ISBN ${isbn}. Try the title instead.`;
    } catch (error) {
      problem = message(error);
    } finally {
      busy = false;
    }
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const value = typed.trim();
    if (!value) return;
    const isbn = toIsbn13(value);
    if (isbn) return lookUp(isbn);
    if (/^[\d\s-]+x?$/i.test(value)) {
      problem = "That isn't a valid ISBN. Check the digits, or search by title.";
      return;
    }
    reset();
    busy = true;
    try {
      results = await search(value);
      if (!results.length) problem = 'Nothing found. Try fewer words, or add the author.';
    } catch (error) {
      problem = message(error);
    } finally {
      busy = false;
    }
  }

  const ref = $derived<BookRef | null>(picked ? { title: picked.title, author: picked.author, isbn: picked.isbn || undefined } : null);
  const standings = $derived<Standing[]>(ref ? (app.index?.find(ref) ?? []) : []);

  /** The page or row the actions should name, so Claude finds the same book. */
  function target(s: Standing | undefined): BookRef {
    const isbn = picked?.isbn || undefined;
    if (s && 'book' in s) return { ...refOf(s.book), isbn };
    if (s?.kind === 'feed') return { title: s.entry.title, author: s.entry.author, slug: s.entry.slug, isbn };
    if (s?.kind === 'on-hand') return { title: s.row.title, author: s.row.author, slug: s.row.slug, isbn };
    return { ...ref!, slug: '' };
  }

  function describe(s: Standing): string {
    switch (s.kind) {
      case 'reading':
        return `On the desk${s.book.dateStarted ? ` since ${shortDate(s.book.dateStarted)}` : ''}`;
      case 'read':
        return `Read${s.book.dateRead ? ` ${shortDate(s.book.dateRead)}` : ''}${s.book.rating != null ? ` · ${half(s.book.rating)} out of 10` : ''}`;
      case 'to-read':
        return `On your To read shelf${s.book.dateAdded ? ` since ${shortDate(s.book.dateAdded)}` : ''}`;
      case 'dismissed':
        return `You passed on it${s.dismissal.date ? ` on ${shortDate(s.dismissal.date)}` : ''}${s.dismissal.reason && s.dismissal.reason !== '—' ? ` (${s.dismissal.reason.replace(/-/g, ' ')})` : ''}`;
      case 'feed':
        return 'One of the scout\'s picks, waiting to be screened';
      case 'on-hand':
        return 'On hand: the file is in your library';
    }
  }

  const find = (kind: Standing['kind']) => standings.find((s) => s.kind === kind);
</script>

<header class="hdr">
  <h1 class="t-xl">Scan</h1>
</header>

{#if supported !== false}
  <div class="camera" class:on={scanning}>
    <video bind:this={video} muted playsinline aria-label="Camera view"></video>
    {#if scanning}
      <div class="finder" aria-hidden="true"><i></i><i></i><i></i><i></i><span class="sweep"></span></div>
      <p class="cam-hint">Hold the barcode on the back cover inside the frame</p>
    {:else}
      <div class="cam-idle">
        <Icon name="scan" size={44} />
        <button class="lib-btn lib-btn-primary" onclick={scan} disabled={supported == null || busy}>Scan a barcode</button>
      </div>
    {/if}
  </div>
  {#if scanning}
    <div class="pad scan-status">
      <p class="meta" class:problem={looking.problem} aria-live="polite" data-testid="scan-status">{looking.text}</p>
      <button class="lib-btn" onclick={stop}>Stop camera</button>
    </div>
  {/if}
{:else}
  <p class="pad meta">This browser can't read barcodes, so type the ISBN from the back cover or the copyright page.</p>
{/if}

<form class="pad lookup" onsubmit={submit}>
  <label class="field grow">
    <span class="label">ISBN, or title and author</span>
    <input type="search" bind:value={typed} autocomplete="off" enterkeyhint="search" placeholder="9780141439518 or middlemarch eliot" />
  </label>
  <button class="lib-btn" type="submit" disabled={busy || !typed.trim()}>Look up</button>
</form>

{#if busy}<p class="pad meta">Looking it up…</p>{/if}
{#if problem}<p class="pad notice" role="status">{problem}</p>{/if}

{#if results.length && !picked}
  <ul class="pad list">
    {#each results as r, i (r.key + i)}
      <li>
        <button class="result" onclick={() => (picked = r)}>
          <BookCover title={r.title} author={r.author} coverUrl={r.coverUrl} width={44} />
          <span class="grow"><span class="label">{r.title}</span><br /><span class="meta">{r.author}{#if r.year}{' '}· {r.year}{/if}</span></span>
        </button>
      </li>
    {/each}
  </ul>
{/if}

{#if picked && ref}
  {@const reading = find('reading')}
  {@const read = find('read')}
  {@const toRead = find('to-read')}
  {@const dismissed = find('dismissed')}
  {@const feed = find('feed')}
  {@const onHand = find('on-hand')}
  {@const notes = app.waitingFor(target(reading ?? toRead ?? feed ?? onHand))}
  <article class="lib-sheet found" data-testid="found">
    <div class="sheet-head">
      <BookCover title={picked.title} author={picked.author} coverUrl={picked.coverUrl} width={72} />
      <div>
        <h2 class="t-m">{picked.title}</h2>
        <p class="meta">{picked.author}{#if picked.year}{' '}· {picked.year}{/if}</p>
        {#if picked.isbn}<p class="meta">ISBN {picked.isbn}</p>{/if}
      </div>
    </div>
    <ul class="standings" data-testid="standings">
      {#each standings as s, i (i)}<li>{describe(s)}</li>{:else}<li>New to your library</li>{/each}
    </ul>
    <WaitingChips {notes} />
    {#if !notes.length}
      <div class="found-actions">
        {#if reading}
          <button class="lib-btn" onclick={() => (app.ask = { action: 'note', ref: target(reading) })}>Note</button>
          <button class="lib-btn lib-btn-primary" onclick={() => (app.ask = { action: 'finish', ref: target(reading) })}>Finished</button>
        {:else if read}
          <p class="meta">Already on the Read shelf.</p>
        {:else if toRead}
          <button class="lib-btn lib-btn-primary" onclick={() => (app.ask = { action: 'start', ref: target(toRead) })}>Start reading</button>
        {:else if dismissed}
          <button class="lib-btn" onclick={() => (app.ask = { action: 'add', ref: target(undefined) })}>Want it after all</button>
          <p class="meta">Claude will check with you.</p>
        {:else if feed}
          <button class="lib-btn lib-btn-primary" onclick={() => app.act('watch', target(feed))}>Want to read</button>
          <button class="lib-btn" onclick={() => (app.ask = { action: 'pass', ref: target(feed) })}>Not for me</button>
        {:else}
          <button class="lib-btn lib-btn-primary wide" onclick={() => (app.ask = { action: 'add', ref: target(onHand) })}>Want to read</button>
          <div class="two">
            <button class="lib-btn lib-btn-secondary" onclick={() => (app.ask = { action: 'read', ref: target(onHand) })}>Read it before</button>
            <button class="lib-btn" onclick={() => (app.ask = { action: 'pass', ref: target(onHand) })}>Not for me</button>
          </div>
          <button class="lib-btn lib-btn-quiet wide" onclick={() => (app.ask = { action: 'start', ref: target(onHand) })}>Start reading it now</button>
        {/if}
      </div>
    {/if}
    <p class="meta credit">Book details from Open Library.</p>
  </article>
{/if}
