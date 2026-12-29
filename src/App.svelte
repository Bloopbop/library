<script lang="ts">
  import { onMount, tick } from 'svelte';
  import ActionSheet from './components/ActionSheet.svelte';
  import AddPassage from './components/AddPassage.svelte';
  import FromLibby from './components/FromLibby.svelte';
  import NavBar from './components/NavBar.svelte';
  import NowPlaying from './components/NowPlaying.svelte';
  import { isBook, router, sectionOf, type Section } from './lib/router.svelte';
  import { app } from './lib/state.svelte';
  import { freshFeed } from './lib/views';
  import BookPage from './views/BookPage.svelte';
  import Home from './views/Home.svelte';
  import Player from './views/Player.svelte';
  import RateRun from './views/RateRun.svelte';
  import Scan from './views/Scan.svelte';
  import Scout from './views/Scout.svelte';
  import Settings from './views/Settings.svelte';
  import Shared from './views/Shared.svelte';
  import Shelves from './views/Shelves.svelte';

  onMount(() => {
    void app.init();
  });

  const route = $derived(router.route);
  const fresh = $derived(freshFeed().length);
  // A book page keeps the nav on the section it was opened from; opened from a link, on its own shelf.
  const section = $derived.by((): Section => {
    if (!isBook(route)) return sectionOf(route);
    if (router.from) return router.from;
    return app.index?.book(route.slug)?.shelf === 'reading' ? 'home' : 'shelf';
  });

  // After a page change, take screen readers to the new page's heading.
  $effect(() => {
    if (!router.changes) return;
    void tick().then(() => {
      const heading = document.querySelector<HTMLElement>('main h1');
      if (!heading || document.querySelector('dialog[open]')) return;
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    });
  });

  // Re-render "synced 3 min ago" now and then.
  let now = $state(Date.now());
  onMount(() => {
    const timer = setInterval(() => (now = Date.now()), 30_000);
    return () => clearInterval(timer);
  });
</script>

<main>
  {#if !app.ready}
    <p class="empty">Opening…</p>
  {:else}
    {#if app.error}
      <p class="notice error pad-top" role="alert">{app.error}</p>
    {/if}
    {#if !app.settings || route.name === 'settings'}
      <Settings />
    {:else if !app.vault}
      <p class="empty">{app.syncing ? 'Reading the vault for the first time…' : "The vault hasn't been read yet."}</p>
    {:else if route.name === 'scout'}
      <Scout />
    {:else if route.name === 'shelf'}
      {#key route.tab}<Shelves tab={route.tab} />{/key}
    {:else if route.name === 'scan'}
      <Scan />
    {:else if route.name === 'shared'}
      <Shared />
    {:else if route.name === 'rate'}
      <RateRun />
    {:else if route.name === 'read'}
      {#await import('./views/Reader.svelte')}
        <p class="empty">Opening the reader…</p>
      {:then { default: Reader }}
        {#key route.slug}<Reader slug={route.slug} />{/key}
      {:catch}
        <p class="empty">The reader couldn't be loaded. Close Library and open it again.</p>
      {/await}
    {:else if route.name === 'listen'}
      {#key route.slug}<Player slug={route.slug} />{/key}
    {:else if route.name === 'book'}
      {#key route.slug}<BookPage slug={route.slug} />{/key}
    {:else}
      <Home {now} />
    {/if}
  {/if}
</main>

{#if app.settings && route.name !== 'read'}
  <NavBar {section} {fresh}>{#if route.name !== 'listen'}<NowPlaying />{/if}</NavBar>
{/if}

{#if app.toast}
  <div class="toast" role="status" data-testid="toast">
    <span>{app.toast.text}</span>
    {#if app.toast.undo}
      <button
        type="button"
        onclick={() => {
          app.toast?.undo?.();
          app.toast = null;
        }}>Undo</button
      >
    {/if}
  </div>
{/if}

{#if app.adding}
  {#key app.adding}
    {#if app.adding.libby || app.adding.from?.libby}<FromLibby adding={app.adding} />{:else}<AddPassage adding={app.adding} />{/if}
  {/key}
{/if}

{#if app.ask}
  {#key app.ask}<ActionSheet ask={app.ask} />{/key}
{/if}
