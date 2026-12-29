<script lang="ts">
  import AudiobookFiles from '../components/AudiobookFiles.svelte';
  import BookCover from '../components/BookCover.svelte';
  import Elsewhere from '../components/Elsewhere.svelte';
  import Icon from '../components/Icon.svelte';
  import FilePicker from '../components/FilePicker.svelte';
  import WaitingChips from '../components/WaitingChips.svelte';
  import { isPdf } from '../lib/book-files';
  import { device } from '../lib/device';
  import { capitalise, daysSince, half, megabytes, plural, refOf, shortDate } from '../lib/format';
  import { whereIn } from '../lib/passages';
  import { href, router, type Route } from '../lib/router.svelte';
  import { app } from '../lib/state.svelte';
  import { copies, reading, type KeptBook, type Reading } from '../lib/store';
  import { tone } from '../lib/tones';
  import { closing, pendingRating } from '../lib/views';
  import { allowSound } from '../narrator/allow';

  let { slug }: { slug: string } = $props();

  const book = $derived(app.index?.book(slug));
  const file = $derived(book && app.fileOf(book));
  let place = $state.raw<Reading>();
  let kept = $state.raw<KeptBook>();
  /** Known once it has been opened: a PDF of scanned pages has nothing to read aloud. */
  const silent = $derived(kept?.pdf?.parts === null);
  let picking = $state(false);
  $effect(() => {
    void reading.get(slug).then((r) => (place = r));
    if (file) void copies.get(file.sha).then((copy) => (kept = copy));
  });

  const LEDGE = { reading: 'is-reading', 'to-read': 'is-toread', read: 'is-read' } as const;

  // Back returns to the page this was opened from; opened from a link, to the book's own shelf.
  const home = $derived<Route>(book?.shelf === 'reading' ? { name: 'home' } : { name: 'shelf', tab: book?.shelf === 'read' ? 'read' : 'to-read' });

  /** Opens the page in the Obsidian app, when Settings names the vault. */
  const obsidian = $derived.by(() => {
    const vault = app.settings?.obsidianVault?.trim();
    if (!vault || !book) return '';
    return `obsidian://open?vault=${encodeURIComponent(vault)}&file=${encodeURIComponent(book.path.replace(/\.md$/, ''))}`;
  });
</script>

{#if !book}
  <div class="topbar">
    <button class="ibtn" onclick={() => router.back({ name: 'home' })} aria-label="Back"><Icon name="back" /></button>
  </div>
  <p class="empty">That book isn't in the vault any more. Claude may have moved it to another shelf.</p>
  <p class="center"><a class="acc" href={href({ name: 'shelf', tab: 'to-read' })}>Go to the shelves</a></p>
{:else}
  {@const notes = app.waitingFor(refOf(book))}
  {@const days = daysSince(book.dateStarted)}
  {@const about = book.shelf === 'read' ? '' : capitalise(book.genre)}
  <div class="topbar">
    <button class="ibtn back" onclick={() => router.back(home)} aria-label="Back"><Icon name="back" /></button>
    {#if obsidian}<a class="lib-btn lib-btn-quiet acc" href={obsidian}>Open in Obsidian <Icon name="external" size={18} /></a>{/if}
  </div>

  <article class="bookpage" data-testid="book">
    <div class="lib-shelf {LEDGE[book.shelf]} flush">
      <div class="lib-shelf-body">
        <div class="hero">
          <BookCover title={book.title} author={book.author} slug={book.slug} spineColor={book.spineColor} coverUrl={book.coverUrl} width={136} />
          <div class="hero-side">
            {#if book.shelf === 'read'}
              {#if book.dnf}
                <p class="label">Unfinished</p>
              {:else if (pendingRating(book) ?? book.rating) != null}
                {@const shownRating = (pendingRating(book) ?? book.rating)!}
                <p class="lib-rating-num" aria-label="Rated {half(shownRating)} out of 10">{half(shownRating)}</p>
                <p class="meta">{pendingRating(book) != null ? 'out of 10, waiting for Claude' : 'out of 10'}</p>
              {:else}
                <p class="meta">No rating yet</p>
              {/if}
              {#if book.dateRead}<p class="meta gap">Read {shortDate(book.dateRead)}</p>{/if}
            {:else if book.shelf === 'reading'}
              <p class="label">On the desk</p>
              {#if book.dateStarted}<p class="meta">Started {shortDate(book.dateStarted)}{#if days != null && days > 0}, {plural(days, 'day')} in{/if}</p>{/if}
            {:else}
              <p class="label">To read</p>
              {#if book.dateAdded}<p class="meta">Added {shortDate(book.dateAdded)}{#if book.recommendedBy}{' '}by {book.recommendedBy === 'human' ? 'you' : `the ${book.recommendedBy}`}{/if}</p>{/if}
            {/if}
          </div>
        </div>
        <div class="lib-ledge"></div>
      </div>
    </div>

    <div class="pad">
      <h1 class="t-l">{book.title}</h1>
      <p class="meta">{book.author}{#if book.year}{' '}· {book.year}{/if}{#if book.pages}{' '}· {book.pages} pages{/if}</p>
      {#if about}<p class="meta" data-testid="about">{about}</p>{/if}
    </div>

    {#if file}
      <div class="pad open-book" data-testid="book-file">
        <div class="open-buttons">
          <a class="lib-btn lib-btn-secondary" href={href({ name: 'read', slug: book.slug })}><Icon name="open" /> Open the book</a>
          {#if !silent}<a class="lib-btn" href={href({ name: 'read', slug: book.slug })} onclick={() => (allowSound(), (app.listenNext = true))}><Icon name="listen" /> Listen</a>{/if}
        </div>
        <p class="meta file-line">
          <span>{place?.cfi ? whereIn(place) : `${isPdf(file.path) ? 'PDF' : 'EPUB'}, ${megabytes(file.size)}`}{#if kept}{' '}· kept on this {device}{/if}</span>
          {#if (app.vault?.bookFiles.length ?? 0) > 1}<button class="linkish" onclick={() => (picking = true)}>Change file</button>{/if}
        </p>
      </div>
    {:else if app.vault?.bookFiles.length}
      <div class="pad" data-testid="book-file"><button class="lib-btn wide" onclick={() => (picking = true)}>Choose its file</button></div>
    {/if}
    <AudiobookFiles {book} />
    {#if picking}<FilePicker {book} current={file?.path} onclose={() => (picking = false)} />{/if}

    {#if notes.length}<div class="pad"><WaitingChips {notes} /></div>{/if}

    {#if book.shelf === 'reading' && !closing(notes)}
      <div class="row pad actions">
        <button class="lib-btn" onclick={() => (app.ask = { action: 'note', ref: refOf(book) })}>Note</button>
        <button class="lib-btn lib-btn-primary" onclick={() => (app.ask = { action: 'finish', ref: refOf(book) })}>Finished</button>
        <button class="lib-btn lib-btn-quiet" onclick={() => (app.ask = { action: 'abandon', ref: refOf(book) })}>Stop</button>
      </div>
    {:else if book.shelf === 'read' && !book.dnf && !notes.some((w) => w.note.action === 'rate')}
      <div class="row pad actions">
        {#if book.rating == null}
          <button class="lib-btn lib-btn-primary" onclick={() => (app.ask = { action: 'rate', ref: refOf(book) })}>Rate it</button>
        {:else}
          <button class="lib-btn" onclick={() => (app.ask = { action: 'rate', ref: refOf(book) })}>Change rating</button>
        {/if}
      </div>
    {:else if book.shelf === 'to-read' && notes.every((w) => w.note.action === 'note')}
      <div class="row pad actions">
        <button class="lib-btn lib-btn-primary" onclick={() => (app.ask = { action: 'start', ref: refOf(book) })}>Start reading</button>
        <button class="lib-btn lib-btn-quiet" onclick={() => (app.ask = { action: 'pass', ref: refOf(book) })}>Not for me</button>
      </div>
    {/if}

    {#if book.shelf !== 'to-read' || notes.some((w) => w.note.action === 'start')}
      <div class="pad open-book" data-testid="passages">
        <button class="lib-btn" onclick={() => (app.adding = { book })}><Icon name="passage" /> Save a passage</button>
        <p class="meta file-line">
          <span>From a paper book, a loan or another app.</span>
          <button class="linkish" onclick={() => (app.adding = { book, libby: true })}>Bring in highlights from Libby</button>
        </p>
      </div>
    {/if}
    <Elsewhere {book} />

    {#if book.response}
      <figure class="card quote">
        <figcaption class="meta">Response</figcaption>
        <blockquote>{book.response}</blockquote>
      </figure>
    {/if}

    {#if book.logline}
      <section class="pad block"><h2 class="label">The book</h2><p class="body">{book.logline}</p></section>
    {/if}
    {#if book.matchReason}
      <section class="pad block"><h2 class="label">Why it's on the list</h2><p class="body">{book.matchReason}</p></section>
    {/if}
    {#if book.recommendation}
      <section class="pad block"><h2 class="label">If someone asks</h2><p class="body">{book.recommendation}</p></section>
    {/if}
    {#if book.shelf === 'reading' && book.lastLog}
      <section class="pad block">
        <h2 class="label">Talked about</h2>
        <p class="body">{plural(book.logCount, 'time')}, last {shortDate(book.lastLog.date)}{#if book.lastLog.marker}: {book.lastLog.marker}{/if}</p>
      </section>
    {/if}

    {#if book.tags.length}
      <div class="row pad tags">{#each book.tags as tag, i (tag + i)}<span class="tag">{tag.replace(/-/g, ' ')}</span>{/each}</div>
    {/if}

    {#if book.similar.length}
      <section class="pad block">
        <h2 class="label">On the shelf near it</h2>
        <ul class="list">
          {#each book.similar as s (s.slug)}
            {@const other = app.index?.book(s.slug)}
            <li class="near">
              <span class="mini-spine" style="--tone: var(--{tone(s.slug, other?.spineColor ?? '')})" aria-hidden="true"></span>
              <div class="grow">
                {#if other}<a class="label" href={href({ name: 'book', slug: other.slug })}>{other.title}</a>{:else}<p class="label">{s.slug.replace(/-/g, ' ')}</p>{/if}
                {#if s.why}<p class="meta">{s.why}</p>{/if}
              </div>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <p class="pad meta path">{book.path}</p>
  </article>
{/if}
