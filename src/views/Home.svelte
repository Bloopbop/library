<script lang="ts">
  import BookCover from '../components/BookCover.svelte';
  import Icon from '../components/Icon.svelte';
  import Shelf from '../components/Shelf.svelte';
  import Spine from '../components/Spine.svelte';
  import WaitingChips from '../components/WaitingChips.svelte';
  import { daysSince, plural, refOf, shortDate } from '../lib/format';
  import { href } from '../lib/router.svelte';
  import { app } from '../lib/state.svelte';
  import { closing, freshFeed, ghosts, newestRead, newestToRead, pendingRating, readyNow, settled, syncLine, unrated } from '../lib/views';

  let { now }: { now: number } = $props();

  const books = $derived(app.vault?.books ?? []);
  const reading = $derived(books.filter((b) => b.shelf === 'reading').sort((a, b) => b.dateStarted.localeCompare(a.dateStarted)));
  let picked = $state('');
  const current = $derived(reading.find((b) => b.slug === picked) ?? reading[0]);

  const feed = $derived((app.vault?.feed ?? []).filter((e) => !settled(e)));
  const fresh = $derived(freshFeed());
  const held = $derived(feed.filter((e) => e.status === 'hold'));
  const toRead = $derived(newestToRead());
  const read = $derived(newestRead());
  const wanted = $derived(ghosts(['add', 'watch'], ['to-read', 'reading', 'read']));
  const justRead = $derived(ghosts(['read'], ['read']));
  const ready = $derived(readyNow().slice(0, 10));
  const queued = $derived(app.waiting.filter((w) => w.state === 'queued' || w.state === 'failed'));
  const status = $derived(syncLine(now));
  const toRate = $derived(unrated().filter((b) => !(app.prefs.notRemembered ?? []).includes(b.slug)).length);
</script>

<header class="hdr">
  <div>
    <p class="meta"><span class="dot" class:off={!app.online}></span>{status}</p>
    <h1 class="t-xl">Library</h1>
  </div>
  <button class="ibtn is-soft" class:spin={app.syncing} onclick={() => app.syncNow()} disabled={app.syncing} aria-label="Sync now" data-testid="sync">
    <Icon name="sync" />
  </button>
</header>

<Shelf name="On the desk" count={reading.length} tone="reading" testid="desk-shelf">
  {#each reading as book (book.slug)}
    <BookCover
      title={book.title}
      author={book.author}
      slug={book.slug}
      spineColor={book.spineColor}
      coverUrl={book.coverUrl}
      width={108}
      up={reading.length > 1 && book === current}
      onclick={reading.length > 1 ? () => (picked = book.slug) : undefined}
      href={reading.length > 1 ? '' : href({ name: 'book', slug: book.slug })}
    />
  {/each}
</Shelf>

{#if current}
  {@const notes = app.waitingFor(refOf(current))}
  {@const days = daysSince(current.dateStarted)}
  <div class="desknow" data-testid="desk">
    <h2 class="t-m"><a href={href({ name: 'book', slug: current.slug })}>{current.title}</a></h2>
    <p class="meta">
      {current.author}{#if current.dateStarted}{' '}· started {shortDate(current.dateStarted)}{/if}{#if days != null && days > 0}{' '}·
        {plural(days, 'day')} in{/if}
    </p>
    {#if current.lastLog}
      <p class="meta">Last talked about {shortDate(current.lastLog.date)}{#if current.lastLog.marker}: {current.lastLog.marker}{/if}</p>
    {/if}
    <WaitingChips {notes} />
    {#if !closing(notes)}
      <div class="row actions">
        <button class="lib-btn" onclick={() => (app.ask = { action: 'note', ref: refOf(current) })}>Note</button>
        <button class="lib-btn lib-btn-primary" onclick={() => (app.ask = { action: 'finish', ref: refOf(current) })}>Finished</button>
        <button class="lib-btn lib-btn-quiet" onclick={() => (app.ask = { action: 'abandon', ref: refOf(current) })}>Stop</button>
      </div>
    {/if}
  </div>
{:else}
  <p class="below meta">Nothing on the desk. Start something from <a class="acc" href={href({ name: 'shelf', tab: 'to-read' })}>To read</a>.</p>
{/if}

<Shelf name="Scout" count={feed.length} tone="scout" more={href({ name: 'scout' })} moreLabel={fresh.length ? 'Screen' : 'Open'} testid="scout-shelf">
  {#each feed as entry (entry.slug)}
    <BookCover title={entry.title} author={entry.author} slug={entry.slug} waiting={app.waitingFor(entry).length > 0} href={href({ name: 'scout' })} />
  {/each}
  {#snippet after()}
    <p class="below meta" data-testid="scout-line">
      {#if fresh.length}{plural(fresh.length, 'pick')} to screen{#if held.length}, {held.length} held{/if}.
      {:else if held.length}{plural(held.length, 'pick')} held, nothing new to screen.
      {:else}Nothing new to screen. Claude's next scout fills this shelf.{/if}
    </p>
  {/snippet}
</Shelf>

<Shelf name="To read" count={books.filter((b) => b.shelf === 'to-read').length} tone="toread" more={href({ name: 'shelf', tab: 'to-read' })} testid="toread-shelf">
  {#each wanted as w (w.key)}
    <BookCover title={w.note.title} author={w.note.author} slug={w.note.slug} waiting />
  {/each}
  {#each toRead.slice(0, 12) as book (book.slug)}
    <BookCover title={book.title} author={book.author} slug={book.slug} spineColor={book.spineColor} coverUrl={book.coverUrl} href={href({ name: 'book', slug: book.slug })} />
  {/each}
  {#snippet after()}
    {#if wanted.length}
      <p class="below meta">{wanted.map((w) => w.note.title).join(', ')} {wanted.length === 1 ? 'joins' : 'join'} the shelf once Claude files {wanted.length === 1 ? 'it' : 'them'}.</p>
    {/if}
  {/snippet}
</Shelf>

<Shelf name="Read" count={books.filter((b) => b.shelf === 'read').length} tone="read" spines more={href({ name: 'shelf', tab: 'read' })} testid="read-shelf">
  {#each justRead as w (w.key)}
    <Spine title={w.note.title} author={w.note.author} slug={w.note.slug} rating={w.note.rating ?? null} waiting />
  {/each}
  {#each read.slice(0, 14) as book (book.slug)}
    <Spine
      title={book.title}
      author={book.author}
      slug={book.slug}
      spineColor={book.spineColor}
      pages={book.pages}
      rating={pendingRating(book) ?? book.rating}
      pending={pendingRating(book) != null}
      href={href({ name: 'book', slug: book.slug })}
    />
  {/each}
  {#snippet after()}
    {#if toRate}
      <p class="below meta" data-testid="rate-prompt">{plural(toRate, 'older read')} {toRate === 1 ? 'has' : 'have'} no rating. <a class="acc" href={href({ name: 'rate' })}>Rate them</a></p>
    {/if}
  {/snippet}
</Shelf>

{#if ready.length}
  <Shelf name="Ready to start" count={ready.length} tone="onhand" more={href({ name: 'shelf', tab: 'on-hand' })} moreLabel="On hand" testid="ready-shelf">
    {#each ready as item, i (item.slug + i)}
      {@const book = item.standing && 'book' in item.standing ? item.standing.book : null}
      <BookCover
        title={item.title}
        author={item.author}
        slug={item.slug}
        spineColor={book?.spineColor ?? ''}
        coverUrl={book?.coverUrl ?? ''}
        href={book ? href({ name: 'book', slug: book.slug }) : href({ name: 'shelf', tab: 'on-hand' })}
      />
    {/each}
    {#snippet after()}<p class="below meta">Claude's picks from the books you have on hand.</p>{/snippet}
  </Shelf>
{/if}

{#if queued.length}
  <section class="pad">
    <h2 class="label">Not sent yet</h2>
    <p class="meta">These go to the vault as soon as GitHub can be reached.</p>
    <WaitingChips notes={queued} showTitle />
  </section>
{/if}
