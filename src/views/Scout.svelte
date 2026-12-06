<script lang="ts">
  import BookCover from '../components/BookCover.svelte';
  import Icon from '../components/Icon.svelte';
  import WaitingChips from '../components/WaitingChips.svelte';
  import { shortDate } from '../lib/format';
  import { href } from '../lib/router.svelte';
  import { app } from '../lib/state.svelte';
  import type { FeedEntry } from '../lib/types';
  import type { Standing } from '../lib/vault';
  import { settled } from '../lib/views';

  // Claude's scout picks, one card at a time: Want to read, Hold or Pass. Each verdict is a note for Claude.
  const feed = $derived(app.vault?.feed ?? []);
  const verdict = (e: FeedEntry) => app.waitingFor(e).some((w) => w.note.action === 'watch' || w.note.action === 'pass');
  const held = (e: FeedEntry) => e.status === 'hold' || app.waitingFor(e).some((w) => w.note.action === 'hold');
  const open = $derived(feed.filter((e) => !settled(e)));
  const toScreen = $derived([...open.filter((e) => !held(e) && !verdict(e)), ...open.filter((e) => held(e) || verdict(e))]);
  const done = $derived(feed.filter((e) => settled(e)));

  let pager = $state<HTMLDivElement>();
  let at = $state(0);
  function onScroll() {
    if (pager) at = Math.round(pager.scrollLeft / pager.clientWidth);
  }
  function go(step: number) {
    if (!pager) return;
    const next = Math.max(0, Math.min(toScreen.length - 1, at + step));
    pager.scrollTo({ left: next * pager.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    at = next;
  }

  function describe(s: Standing): string {
    switch (s.kind) {
      case 'reading':
        return 'On the desk now';
      case 'read':
        return `Read${s.book.dateRead ? ` ${shortDate(s.book.dateRead)}` : ''}`;
      case 'to-read':
        return 'On your To read shelf';
      case 'dismissed':
        return `Passed on ${shortDate(s.dismissal.date)}`;
      default:
        return '';
    }
  }
</script>

<header class="hdr">
  <div>
    <p class="meta">{toScreen.length ? `${at + 1} of ${toScreen.length}` : 'All screened'}</p>
    <h1 class="t-xl">Scout</h1>
  </div>
  {#if toScreen.length > 1}
    <div class="row tight">
      <button class="ibtn is-soft" onclick={() => go(-1)} disabled={at === 0} aria-label="Previous pick"><Icon name="prev" /></button>
      <button class="ibtn is-soft" onclick={() => go(1)} disabled={at >= toScreen.length - 1} aria-label="Next pick"><Icon name="next" /></button>
    </div>
  {/if}
</header>

{#if toScreen.length}
  <div class="pager" bind:this={pager} onscroll={onScroll}>
    {#each toScreen as entry (entry.slug)}
      {@const notes = app.waitingFor(entry)}
      {@const isHeld = held(entry)}
      <article class="card scout-card" data-testid="candidate" aria-label="{entry.title} by {entry.author}">
        <div class="lib-shelf is-scout flush">
          <div class="lib-shelf-body">
            <div class="hero">
              <BookCover title={entry.title} author={entry.author} slug={entry.slug} />
              <div class="hero-side">
                {#if entry.marker}<span class="tag inverse">{entry.marker.charAt(0).toUpperCase() + entry.marker.slice(1)} pick</span>{/if}
                <h2 class="t-l">{entry.title}</h2>
                <p class="meta">{entry.author}{#if entry.year}{' '}· {entry.year}{/if}</p>
              </div>
            </div>
            <div class="lib-ledge"></div>
          </div>
        </div>
        {#if entry.pitch}<p class="pitch">{entry.pitch}</p>{/if}
        {#each entry.extra as line, i (i)}<p class="pitch meta">{line}</p>{/each}
        {#if entry.tags.length}<div class="row tags">{#each entry.tags as tag, i (tag + i)}<span class="tag">{tag.replace(/-/g, ' ')}</span>{/each}</div>{/if}
        {#if entry.source}<p class="meta">Source: {entry.source}</p>{/if}
        {#if isHeld && !notes.length}<p class="meta strong">Held: it stays for the next screening.</p>{/if}
        <WaitingChips {notes} />
        {#if !verdict(entry)}
          <div class="verdicts">
            <button class="lib-btn" onclick={() => (app.ask = { action: 'pass', ref: entry })}>Pass</button>
            <button class="lib-btn" aria-pressed={isHeld} disabled={isHeld} onclick={() => app.act('hold', entry)}>{isHeld ? 'Held' : 'Hold'}</button>
            <button class="lib-btn lib-btn-primary" onclick={() => app.act('watch', entry)}>Want to read</button>
          </div>
        {/if}
      </article>
    {/each}
  </div>
{:else}
  <p class="empty" data-testid="all-screened">Nothing new to screen. Claude's next scout fills this.</p>
{/if}

{#if done.length}
  <section class="pad">
    <h2 class="label">Already on your shelves</h2>
    <ul class="list">
      {#each done as entry (entry.slug)}
        {@const s = settled(entry)!}
        <li data-testid="candidate">
          <div class="grow">
            {#if 'book' in s}<a class="label" href={href({ name: 'book', slug: s.book.slug })}>{entry.title}</a>{:else}<p class="label">{entry.title}</p>{/if}
            <p class="meta">{entry.author} · {describe(s)}</p>
          </div>
        </li>
      {/each}
    </ul>
  </section>
{/if}
