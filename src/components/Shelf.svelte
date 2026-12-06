<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  // A shelf: heading and count, a sideways row of books, and the tinted acrylic
  // ledge in front of their lower edge (the design system's Shelf component).
  let {
    name,
    count = null,
    tone,
    more = '',
    moreLabel = 'Full shelf',
    spines = false,
    testid = '',
    children,
    after,
  }: {
    name: string;
    count?: number | null;
    tone: 'reading' | 'scout' | 'toread' | 'read' | 'onhand' | 'passed';
    more?: string;
    moreLabel?: string;
    spines?: boolean;
    testid?: string;
    children: Snippet;
    after?: Snippet;
  } = $props();
</script>

<section class="lib-shelf is-{tone}" data-testid={testid || undefined}>
  <header class="lib-shelf-head">
    <h2 class="lib-shelf-name">{name}{#if count != null}<span class="lib-shelf-count"><span class="sr-only">, </span>{count}</span>{/if}</h2>
    {#if more}<a class="lib-shelf-more" href={more}>{moreLabel} <Icon name="arrow" size={18} /></a>{/if}
  </header>
  <div class="lib-shelf-body">
    <div class="lib-shelf-row" class:is-spines={spines}>{@render children()}</div>
    <div class="lib-ledge"></div>
  </div>
  {@render after?.()}
</section>
