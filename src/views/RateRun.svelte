<script lang="ts">
  import BookCover from '../components/BookCover.svelte';
  import Icon from '../components/Icon.svelte';
  import RatingControl from '../components/RatingControl.svelte';
  import { half, plural, refOf, shortDate } from '../lib/format';
  import { router } from '../lib/router.svelte';
  import { app } from '../lib/state.svelte';
  import { unrated } from '../lib/views';

  // Read books with no rating, one at a time, most recently read first. Each rating is a rate note for Claude.
  let skipped = $state<string[]>([]);
  let rating = $state<number | null>(null);
  let ratedHere = $state(0);
  let saving = $state(false);

  const notRemembered = $derived(app.prefs.notRemembered ?? []);
  const left = $derived(unrated().filter((b) => !notRemembered.includes(b.slug)));
  const queue = $derived(left.filter((b) => !skipped.includes(b.slug)));
  const book = $derived(queue[0]);
  const forgotten = $derived(notRemembered.filter((slug) => app.index?.book(slug)?.rating == null).length);

  // Each book starts with no rating chosen.
  let shown = '';
  $effect(() => {
    const slug = book?.slug ?? '';
    if (slug !== shown) {
      shown = slug;
      rating = null;
    }
  });

  async function save() {
    if (!book || rating == null || saving) return;
    saving = true;
    ratedHere += 1;
    await app.act('rate', refOf(book), { rating });
    saving = false;
  }
</script>

<div class="topbar">
  <button class="ibtn back" onclick={() => router.back({ name: 'shelf', tab: 'read' })} aria-label="Back"><Icon name="back" /></button>
</div>
<header class="hdr rate-hdr">
  <div>
    <p class="meta" data-testid="rate-left">
      {#if queue.length}{plural(queue.length, 'book')} without a rating{#if skipped.length}, {skipped.length} skipped{/if}{:else}Done for now{/if}
    </p>
    <h1 class="t-l">Rate older reads</h1>
  </div>
</header>

{#if book}
  <article data-testid="rate-book" aria-label="{book.title} by {book.author}">
    <div class="lib-shelf is-read flush">
      <div class="lib-shelf-body">
        <div class="hero">
          <BookCover title={book.title} author={book.author} slug={book.slug} spineColor={book.spineColor} coverUrl={book.coverUrl} width={112} />
          <div class="hero-side">
            <p class="label">{book.dateRead ? `Read ${shortDate(book.dateRead)}` : 'Date read not recorded'}</p>
            {#if book.pages}<p class="meta">{book.pages} pages</p>{/if}
          </div>
        </div>
        <div class="lib-ledge"></div>
      </div>
    </div>
    <div class="pad rate-title">
      <h2 class="t-l">{book.title}</h2>
      <p class="meta">{book.author}{#if book.year}{' '}· {book.year}{/if}</p>
    </div>
    {#if book.response}
      <figure class="card quote clamp">
        <figcaption class="meta">From its page</figcaption>
        <blockquote>{book.response}</blockquote>
      </figure>
    {/if}
    <div class="pad"><RatingControl bind:value={rating} /></div>
    <div class="pad rate-actions">
      <button class="lib-btn lib-btn-primary wide" disabled={rating == null || saving} onclick={save}>
        {rating == null ? 'Choose a rating' : `Save ${half(rating)}`}
      </button>
      <div class="two">
        <button class="lib-btn" onclick={() => (skipped = [...skipped, book.slug])}>Skip for now</button>
        <button class="lib-btn lib-btn-quiet" onclick={() => app.setRemembered(book.slug, false)}>Don't remember it</button>
      </div>
    </div>
  </article>
{:else}
  <div class="empty rate-done" data-testid="rate-done">
    <p class="t-m">{ratedHere ? `${plural(ratedHere, 'rating')} sent. That's all of them.` : 'Nothing left to rate.'}</p>
    <p class="meta">Claude files ratings at the start of your next session.</p>
    {#if skipped.length}<button class="lib-btn" onclick={() => (skipped = [])}>Go through the {plural(skipped.length, 'skipped book')} again</button>{/if}
    {#if forgotten}<button class="lib-btn lib-btn-quiet" onclick={() => app.rememberAll()}>Put back the {plural(forgotten, 'book')} you didn't remember</button>{/if}
  </div>
{/if}
