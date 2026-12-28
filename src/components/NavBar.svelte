<script lang="ts">
  import type { Snippet } from 'svelte';
  import { href, type Section } from '../lib/router.svelte';
  import Icon, { type IconName } from './Icon.svelte';

  // The floating nav pill; Scan is the raised accent button in the middle.
  let { section, fresh = 0, children }: { section: Section; fresh?: number; children?: Snippet } = $props();

  const ITEMS: { section: Section; label: string; icon: IconName; to: string }[] = [
    { section: 'home', label: 'Library', icon: 'library', to: href({ name: 'home' }) },
    { section: 'scout', label: 'Scout', icon: 'scout', to: href({ name: 'scout' }) },
    { section: 'scan', label: 'Scan a barcode', icon: 'scan', to: href({ name: 'scan' }) },
    { section: 'shelf', label: 'Shelves', icon: 'shelves', to: href({ name: 'shelf', tab: 'to-read' }) },
    { section: 'settings', label: 'Settings', icon: 'settings', to: href({ name: 'settings' }) },
  ];
</script>

<div class="navwrap">
  {@render children?.()}
  <nav class="lib-nav" aria-label="Sections">
    {#each ITEMS as item (item.section)}
      <a
        href={item.to}
        class:lib-nav-scan={item.section === 'scan'}
        aria-label={item.section === 'scout' && fresh ? `Scout, ${fresh} to screen` : item.label}
        aria-current={section === item.section ? 'page' : undefined}
        data-nav={item.section}
      >
        <Icon name={item.icon} strong={item.section === 'scan'} />
        {#if item.section === 'scout' && fresh}<span class="nav-badge" data-testid="scout-badge">{fresh}</span>{/if}
      </a>
    {/each}
  </nav>
</div>
