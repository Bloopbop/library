<script lang="ts">
  import { onMount } from 'svelte';
  import { collectShared, type Arrival } from '../lib/arrivals';
  import { plural } from '../lib/format';
  import { router } from '../lib/router.svelte';
  import { app, message } from '../lib/state.svelte';
  import type { Book } from '../lib/types';

  // What another app shared with Library, and which book it's from.
  let arrival = $state.raw<Arrival | null>();
  let trouble = $state('');
  let filter = $state('');

  const books = $derived(app.vault?.books ?? []);
  const started = (book: Book) => book.shelf === 'reading' || app.waitingFor(book).some((w) => w.note.action === 'start');
  const wanted = $derived(filter.trim().toLowerCase());
  const shown = $derived(wanted ? books.filter((b) => `${b.title} ${b.author}`.toLowerCase().includes(wanted)).slice(0, 12) : books.filter(started));

  onMount(async () => {
    try {
      arrival = await collectShared();
      const { libby } = arrival ?? {};
      const book = libby && app.index?.find(libby).find((s) => 'book' in s);
      if (book && 'book' in book) choose(book.book);
    } catch (error) {
      arrival = null;
      trouble = message(error);
    }
  });

  function choose(book: Book) {
    if (!arrival) return;
    app.adding = { book, from: arrival };
    router.replace({ name: 'book', slug: book.slug });
  }
</script>

<header class="hdr"><h1 class="t-xl">Shared with Library</h1></header>
{#if arrival === null}
  <p class="empty">{trouble || "There's nothing here any more. Share it again from the other app."}</p>
{:else if arrival}
  <section class="pad" data-testid="shared">
    {#if arrival.libby}
      <p class="body">{plural(arrival.libby.marks.length, 'highlight')} from {arrival.libby.title}, in Libby.</p>
    {:else if arrival.photo}
      <p class="body">A photo of a page.</p>
    {:else}
      <blockquote class="passage-words">{arrival.words ?? arrival.where}</blockquote>
    {/if}
    <h2 class="label sheet-section">Which book is it from?</h2>
    <ul class="rows">
      {#each shown as book (book.slug)}
        <li><button type="button" onclick={() => choose(book)}>{book.title} <span class="meta">{book.author}</span></button></li>
      {:else}
        <li class="meta">{wanted ? 'No book in the vault has that in its title or author.' : 'Nothing is on the desk.'}</li>
      {/each}
    </ul>
    <label class="field">
      <span class="label">Another book</span>
      <input type="search" bind:value={filter} autocomplete="off" placeholder="Title or author" />
    </label>
  </section>
{/if}
