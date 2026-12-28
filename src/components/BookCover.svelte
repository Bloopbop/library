<script lang="ts">
  import { initial, surname, toneStyle } from '../lib/tones';

  // A front cover: the vault's cover_url when it loads, otherwise a typographic
  // cover in the book's spine tone (the design system's Book component).
  let {
    title,
    author = '',
    slug = '',
    spineColor = '',
    coverUrl = '',
    width = 92,
    href = '',
    up = false,
    waiting = false,
    label = '',
    onclick,
  }: {
    title: string;
    author?: string;
    slug?: string;
    spineColor?: string;
    coverUrl?: string;
    width?: number;
    href?: string;
    up?: boolean;
    waiting?: boolean;
    label?: string;
    onclick?: () => void;
  } = $props();

  // Outside Chrome, a site has to allow its pictures to be used here (src/sw.js says why). Open Library does.
  const permission = 'userAgentData' in navigator ? undefined : 'anonymous';

  let failed = $state(false);
  $effect(() => {
    void coverUrl;
    failed = false;
  });

  const showImage = $derived(Boolean(coverUrl) && !failed);
  // The title shrinks for a long word, so "Middlemarch" never breaks mid-word on a narrow cover.
  const longest = $derived(Math.max(4, ...title.split(/\s+/).map((w) => w.length)));
  const titleSize = $derived(Math.min(width * 0.18, (width * 0.76) / (longest * 0.47)));
  const style = $derived(`--w: ${width}px; --title-size: ${titleSize.toFixed(1)}px; ${toneStyle(slug || title, spineColor)}`);
  const name = $derived(label || (author ? `${title} by ${author}` : title));
</script>

{#snippet face()}
  {#if showImage}
    <img src={coverUrl} alt="" crossorigin={permission} loading="lazy" referrerpolicy="no-referrer" onerror={() => (failed = true)} />
  {:else}
    <span class="lib-book-type">
      <span class="lib-book-glyph" aria-hidden="true">{initial(title)}</span>
      <span class="lib-book-title">{title}</span>
      <span class="lib-book-author">{surname(author)}</span>
    </span>
  {/if}
{/snippet}

{#if href}
  <a class="lib-book" class:is-up={up} class:is-waiting={waiting} {href} {style} aria-label={name} data-testid="cover">{@render face()}</a>
{:else if onclick}
  <button type="button" class="lib-book" class:is-up={up} class:is-waiting={waiting} {style} aria-label={name} aria-pressed={up} {onclick} data-testid="cover">{@render face()}</button>
{:else}
  <div class="lib-book" class:is-up={up} class:is-waiting={waiting} {style} role="img" aria-label={name} data-testid="cover">{@render face()}</div>
{/if}
