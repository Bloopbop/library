<script lang="ts">
  import { player, PLAYER_SPEEDS, type Sleep } from '../audiobook/player.svelte';
  import { lasting } from '../lib/format';

  let { onclose }: { onclose: () => void } = $props();

  let dialog = $state<HTMLDialogElement>();
  $effect(() => dialog?.showModal());

  const TIMES: { sleep: Sleep; label: string }[] = [
    { sleep: null, label: 'Off' },
    ...[15, 30, 45, 60].map((minutes) => ({ sleep: { minutes }, label: `${minutes} min` })),
    { sleep: 'chapter', label: 'End of chapter' },
  ];
  const chosen = (sleep: Sleep) => (sleep && player.sleep && sleep !== 'chapter' && player.sleep !== 'chapter' ? sleep.minutes === player.sleep.minutes : sleep === player.sleep);
</script>

<dialog class="sheet" bind:this={dialog} {onclose} aria-labelledby="speed-heading">
  <div class="lib-sheet">
    <h2 id="speed-heading" class="t-m">Speed and sleep timer</h2>
    <h3 class="label sheet-section">Speed for this audiobook</h3>
    <div class="row choices" role="group" aria-label="Speed">
      {#each PLAYER_SPEEDS as speed (speed)}
        <button type="button" class="lib-chip" aria-pressed={player.speed === speed} onclick={() => player.setSpeed(speed)}>{speed}×</button>
      {/each}
    </div>
    <h3 class="label sheet-section">Stop playing after</h3>
    <div class="row choices" role="group" aria-label="Sleep timer">
      {#each TIMES as { sleep, label } (label)}
        {#if sleep !== 'chapter' || player.book?.chapters.length}
          <button type="button" class="lib-chip" aria-pressed={chosen(sleep)} onclick={() => player.setSleep(sleep)}>{label}</button>
        {/if}
      {/each}
    </div>
    <p class="meta sheet-section" role="status">{player.sleepIn === null ? '' : `Stops after ${lasting(player.sleepIn)} more of listening.`}</p>
    <button type="button" class="lib-btn lib-btn-quiet wide" onclick={() => dialog?.close()}>Close</button>
  </div>
</dialog>
