<script lang="ts">
  import { SPEEDS } from '../narrator/listening.svelte';
  import { VOICES } from '../narrator/voices';

  // Who reads, and how fast: for every book in Settings, for one book in the reader.
  let { voice, speed, onvoice, onspeed }: { voice: string; speed: number; onvoice: (id: string) => void; onspeed: (speed: number) => void } = $props();
</script>

<fieldset class="narrators">
  <legend class="label">Narrator</legend>
  {#each VOICES as v (v.id)}
    <label>
      <input type="radio" name="narrator" value={v.id} checked={v.id === voice} onchange={() => onvoice(v.id)} />
      <span>{v.name} <span class="meta">{v.about}</span></span>
    </label>
  {/each}
</fieldset>
<div class="speeds">
  <h3 class="label">Speed</h3>
  <div class="lib-seg" role="group" aria-label="Speed">
    {#each SPEEDS as s (s)}
      <button type="button" aria-pressed={s === speed} onclick={() => onspeed(s)}>{s}×</button>
    {/each}
  </div>
</div>
