<script lang="ts">
  import { half } from '../lib/format';
  import { spineSize, surname, toneStyle } from '../lib/tones';

  // A read book standing on the Read shelf: title set vertically, surname at the
  // foot, rating at the top (the design system's Spine component).
  let {
    title,
    author = '',
    slug = '',
    spineColor = '',
    pages = null,
    rating = null,
    pressed = false,
    waiting = false,
    scale = 1,
    href = '',
    onclick,
  }: {
    title: string;
    author?: string;
    slug?: string;
    spineColor?: string;
    pages?: number | null;
    rating?: number | null;
    pressed?: boolean;
    waiting?: boolean;
    scale?: number;
    href?: string;
    onclick?: () => void;
  } = $props();

  const size = $derived(spineSize(pages, slug || title, scale));
  const style = $derived(`--w: ${size.w}px; --h: ${size.h}px; ${toneStyle(slug || title, spineColor)}`);
  const label = $derived(
    `${title}${author ? ` by ${author}` : ''}${rating != null ? `, rated ${half(rating)}` : ''}${waiting ? ', waiting for Claude' : ''}`,
  );
</script>

{#snippet face()}
  {#if rating != null}<span class="lib-spine-rate">{half(rating)}</span>{/if}
  <span class="lib-spine-title">{title}</span>
  <span class="lib-spine-author">{surname(author)}</span>
{/snippet}

{#if href}
  <a class="lib-spine" class:is-waiting={waiting} {href} {style} aria-label={label} data-testid="spine">{@render face()}</a>
{:else if onclick}
  <button type="button" class="lib-spine" class:is-waiting={waiting} aria-pressed={pressed} {style} aria-label={label} {onclick} data-testid="spine">{@render face()}</button>
{:else}
  <div class="lib-spine" class:is-waiting={waiting} {style} role="img" aria-label={label} data-testid="spine">{@render face()}</div>
{/if}
