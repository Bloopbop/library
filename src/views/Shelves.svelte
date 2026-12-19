<script lang="ts">
  import { untrack } from 'svelte';
  import BookCover from '../components/BookCover.svelte';
  import Icon from '../components/Icon.svelte';
  import Spine from '../components/Spine.svelte';
  import { dismissalTitle, half, monthName, shortDate } from '../lib/format';
  import { nameForSlug } from '../lib/openlibrary';
  import { href, SHELF_TABS, type ShelfTab } from '../lib/router.svelte';
  import { compact } from '../lib/slug';
  import { app } from '../lib/state.svelte';
  import { spineSize } from '../lib/tones';
  import type { Book } from '../lib/types';
  import { ghosts, newestRead, newestToRead, pendingRating, unrated } from '../lib/views';

  let { tab }: { tab: ShelfTab } = $props();

  const LABELS: Record<ShelfTab, string> = { 'to-read': 'To read', read: 'Read', passed: 'Passed' };

  let query = $state('');
  let searching = $state(false);
  const q = $derived(query.trim().toLowerCase());
  const matches = (...fields: string[]) => !q || fields.some((f) => f.toLowerCase().includes(q));

  const books = $derived(app.vault?.books ?? []);

  /** dismissed.csv, newest first, one row per book (an older slug spelling can appear twice). */
  const dismissed = $derived.by(() => {
    const seen = new Set<string>();
    const rows = (app.vault?.dismissed ?? []).filter((d) => {
      const key = compact(d.slug);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return rows.reverse();
  });

  const counts = $derived<Record<ShelfTab, number>>({
    'to-read': books.filter((b) => b.shelf === 'to-read').length,
    read: books.filter((b) => b.shelf === 'read').length,
    passed: dismissed.length,
  });

  // ---- To read: covers three to a shelf, newest first or by author, with books on their way as ghosts.
  // On hand narrows the shelf to books the reader has (on_hand: true on the page), in either order.
  let toReadSort = $state<'newest' | 'author'>('newest');
  let onHandOnly = $state(false);
  const toRead = $derived.by(() => {
    const list = newestToRead().filter((b) => matches(b.title, b.author, b.genre) && (!onHandOnly || b.onHand));
    return toReadSort === 'author' ? [...list].sort((a, b) => a.author.localeCompare(b.author) || a.title.localeCompare(b.title)) : list;
  });
  const wanted = $derived(onHandOnly ? [] : ghosts(['add', 'watch'], ['to-read', 'reading', 'read']).filter((w) => matches(w.note.title, w.note.author)));
  const toReadItems = $derived([
    ...wanted.map((w) => ({ key: w.key, waiting: true, title: w.note.title, author: w.note.author, slug: w.note.slug, book: null as Book | null })),
    ...toRead.map((b) => ({ key: b.slug, waiting: false, title: b.title, author: b.author, slug: b.slug, book: b as Book | null })),
  ]);
  const toReadRows = $derived(Array.from({ length: Math.ceil(toReadItems.length / 3) }, (_, i) => toReadItems.slice(i * 3, i * 3 + 3)));
  const onHandCount = $derived(books.filter((b) => b.shelf === 'to-read' && b.onHand).length);

  // ---- Read: spines packed into shelves that fit the screen.
  type Sort = 'recent' | 'rating' | 'author';
  let sort = $state<Sort>('recent');
  let shelfWidth = $state(320);
  let pulled = $state('');
  const readBooks = $derived.by(() => {
    const list = newestRead().filter((b) => matches(b.title, b.author));
    if (sort === 'rating') return [...list].sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1));
    if (sort === 'author') return [...list].sort((a, b) => a.author.localeCompare(b.author) || a.title.localeCompare(b.title));
    return list;
  });
  const justRead = $derived(ghosts(['read'], ['read']).filter((w) => matches(w.note.title, w.note.author)));
  const rated = $derived(books.filter((b) => b.shelf === 'read' && b.rating != null).length);
  const toRate = $derived(unrated().filter((b) => !(app.prefs.notRemembered ?? []).includes(b.slug)).length);
  const spineRows = $derived.by(() => {
    const items = [
      ...justRead.map((w) => ({ key: w.key, waiting: true, title: w.note.title, author: w.note.author, slug: w.note.slug, pages: null, rating: w.note.rating ?? null, pending: false, color: '', book: null as Book | null })),
      ...readBooks.map((b) => ({ key: b.slug, waiting: false, title: b.title, author: b.author, slug: b.slug, pages: b.pages, rating: b.dnf ? null : (pendingRating(b) ?? b.rating), pending: pendingRating(b) != null, color: b.spineColor, book: b as Book | null })),
    ];
    const rows: (typeof items)[] = [];
    let row: typeof items = [];
    let used = 0;
    for (const item of items) {
      const w = spineSize(item.pages, item.slug || item.title).w + 3;
      if (row.length && used + w > shelfWidth - 44) {
        rows.push(row);
        row = [];
        used = 0;
      }
      row.push(item);
      used += w;
    }
    if (row.length) rows.push(row);
    return rows;
  });
  const pulledBook = $derived(books.find((b) => b.slug === pulled));

  // ---- Passed: the vault keeps only slugs, so older titles come from Open Library, once.
  let looked = $state<Record<string, { title: string; author: string } | null>>({});
  $effect(() => {
    if (tab !== 'passed') return;
    const todo = dismissed.filter((d) => !app.index?.named(d.slug)).map((d) => d.slug);
    let stopped = false;
    void (async () => {
      for (const slug of todo) {
        if (stopped) return;
        if (untrack(() => slug in looked)) continue;
        try {
          const named = await nameForSlug(slug);
          looked = { ...untrack(() => looked), [slug]: named };
        } catch {
          return; // Offline or refused: the slugs in words will do until next time.
        }
      }
    })();
    return () => {
      stopped = true;
    };
  });
  const passed = $derived(
    dismissed
      .map((d) => {
        const named = app.index?.named(d.slug) ?? looked[d.slug] ?? null;
        return { ...d, title: named?.title ?? dismissalTitle(d), author: named?.author ?? '', known: Boolean(named), reason: d.reason && d.reason !== '—' && d.reason !== '-' ? d.reason.replace(/-/g, ' ') : '' };
      })
      .filter((p) => matches(p.title, p.author, p.reason)),
  );
  const passedGroups = $derived.by(() => {
    const groups: { month: string; items: typeof passed }[] = [];
    for (const p of passed) {
      const month = monthName(p.date);
      const last = groups[groups.length - 1];
      if (last?.month === month) last.items.push(p);
      else groups.push({ month, items: [p] });
    }
    return groups;
  });
</script>

<header class="hdr">
  <h1 class="t-xl">Shelves</h1>
  <button class="ibtn is-soft" aria-label={searching ? 'Close search' : 'Search the shelves'} aria-expanded={searching} onclick={() => ((searching = !searching), (query = ''))}>
    <Icon name={searching ? 'close' : 'search'} />
  </button>
</header>

{#if searching}
  <div class="pad search-wrap">
    <input type="search" class="field-input" placeholder="Title, author or genre" bind:value={query} aria-label="Find by title, author or genre" />
  </div>
{/if}

<div class="seg-wrap">
  <nav class="lib-seg tabs" aria-label="Shelves">
    {#each SHELF_TABS as t (t)}
      <a href={href({ name: 'shelf', tab: t })} aria-current={t === tab ? 'page' : undefined}>{LABELS[t]} <span>{counts[t]}</span></a>
    {/each}
  </nav>
</div>

{#if tab === 'to-read'}
  <div class="row pad chip-row" role="group" aria-label="Order and filter">
    <button class="lib-chip" aria-pressed={toReadSort === 'newest'} onclick={() => (toReadSort = 'newest')}>Newest</button>
    <button class="lib-chip" aria-pressed={toReadSort === 'author'} onclick={() => (toReadSort = 'author')}>Author</button>
    <button class="lib-chip" aria-pressed={onHandOnly} onclick={() => (onHandOnly = !onHandOnly)}>On hand · {onHandCount}</button>
  </div>
  {#each toReadRows as row, i (i)}
    <div class="lib-shelf is-toread case">
      <div class="lib-shelf-body">
        <div class="grid3">
          {#each row as item (item.key)}
            <BookCover
              title={item.title}
              author={item.author}
              slug={item.slug}
              spineColor={item.book?.spineColor ?? ''}
              coverUrl={item.book?.coverUrl ?? ''}
              waiting={item.waiting}
              href={item.book ? href({ name: 'book', slug: item.book.slug }) : ''}
            />
          {/each}
        </div>
        <div class="lib-ledge"></div>
      </div>
    </div>
  {:else}
    <p class="empty">{q || onHandOnly ? 'Nothing on this shelf matches.' : 'Nothing to read yet. Scan a book or screen the scout\'s picks.'}</p>
  {/each}
  {#if wanted.length}<p class="pad meta">Dashed covers join the shelf once Claude files them.</p>{/if}
{:else if tab === 'read'}
  <div class="row pad chip-row" role="group" aria-label="Order">
    <button class="lib-chip" aria-pressed={sort === 'recent'} onclick={() => (sort = 'recent')}>Recent</button>
    <button class="lib-chip" aria-pressed={sort === 'rating'} onclick={() => (sort = 'rating')}>By rating</button>
    <button class="lib-chip" aria-pressed={sort === 'author'} onclick={() => (sort = 'author')}>Author</button>
  </div>
  <div class="card peek" aria-live="polite" data-testid="peek">
    {#if pulledBook}
      <div class="grow">
        <p class="t-m clip">{pulledBook.title}</p>
        <p class="meta">
          {pulledBook.author} · {pulledBook.dnf ? 'unfinished' : pulledBook.rating != null ? `${half(pulledBook.rating)} out of 10` : 'no rating yet'}{#if pulledBook.dateRead}{' '}· read {shortDate(pulledBook.dateRead)}{/if}
        </p>
      </div>
      <a class="lib-btn lib-btn-secondary" href={href({ name: 'book', slug: pulledBook.slug })}>Open</a>
    {:else}
      <div class="grow">
        <p class="label">{rated} rated{#if toRate}, {toRate} without a rating{/if}</p>
        <p class="meta">Tap a spine to pull it out.</p>
      </div>
      {#if toRate}<a class="lib-btn lib-btn-secondary" href={href({ name: 'rate' })}>Rate them</a>{/if}
    {/if}
  </div>
  <div bind:clientWidth={shelfWidth}>
    {#each spineRows as row, i (i)}
      <div class="lib-shelf is-read case">
        <div class="lib-shelf-body">
          <div class="lib-shelf-row is-spines">
            {#each row as s (s.key)}
              <Spine
                title={s.title}
                author={s.author}
                slug={s.slug}
                spineColor={s.color}
                pages={s.pages}
                rating={s.rating}
                pending={s.pending}
                waiting={s.waiting}
                scale={0.8}
                pressed={!!s.book && pulled === s.book.slug}
                onclick={s.book ? () => (pulled = pulled === s.book!.slug ? '' : s.book!.slug) : undefined}
              />
            {/each}
          </div>
          <div class="lib-ledge"></div>
        </div>
      </div>
    {:else}
      <p class="empty">{q ? 'Nothing on this shelf matches.' : 'No books read yet.'}</p>
    {/each}
  </div>
{:else}
  <p class="pad meta">Books you passed on. Claude never suggests them again; to reconsider one, tell Claude in the vault.</p>
  <div class="pad">
    {#each passedGroups as g (g.month)}
      <h2 class="label month">{g.month}</h2>
      <ul class="list">
        {#each g.items as p (p.slug)}
          <li class="passed" data-testid="passed">
            <div class="grow">
              <p class="label clip">{p.title}</p>
              <p class="meta">{#if p.author}{p.author} · {/if}{shortDate(p.date)}</p>
            </div>
            {#if p.reason}<span class="tag">{p.reason}</span>{/if}
          </li>
        {/each}
      </ul>
    {:else}
      <p class="empty">{q ? 'Nothing passed matches.' : 'Nothing passed on yet.'}</p>
    {/each}
  </div>
{/if}
