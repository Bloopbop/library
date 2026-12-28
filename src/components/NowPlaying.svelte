<script lang="ts">
  import { player } from '../audiobook/player.svelte';
  import { clock } from '../lib/format';
  import { href } from '../lib/router.svelte';
  import Icon from './Icon.svelte';
</script>

<!-- The audiobook that's open, over the nav, on every page but its own. -->
{#if player.book}
  <div class="nowplaying card" data-testid="now-playing">
    <a href={href({ name: 'listen', slug: player.book.slug })} aria-label="Audiobook: {player.about.title}">
      <span class="label clip">{player.about.title}</span>
      <span class="meta clip">{player.chapter?.title ? `${player.chapter.title}, ` : ''}{clock(player.at)}</span>
    </a>
    <button class="ibtn" onclick={player.toggle} aria-label={player.playing ? 'Pause' : 'Play'}><Icon name={player.playing ? 'pause' : 'play'} /></button>
    <button class="ibtn" onclick={player.close} aria-label="Close the audiobook"><Icon name="close" /></button>
  </div>
{/if}
