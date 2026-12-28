<script lang="ts">
  import { megabytes } from '../lib/format';
  import { CREDIT, MODEL_BYTES } from '../narrator/voices';
  import NarratorChoice from './NarratorChoice.svelte';

  let {
    voice,
    speed,
    onvoice,
    onspeed,
    onstart,
    onclose,
  }: {
    voice: string;
    speed: number;
    onvoice: (id: string) => void;
    onspeed: (speed: number) => void;
    /** Given when the narrator has to be downloaded first. */
    onstart?: () => void;
    onclose: () => void;
  } = $props();

  let dialog = $state<HTMLDialogElement>();
  $effect(() => dialog?.showModal());
</script>

<dialog class="sheet" bind:this={dialog} {onclose} aria-labelledby="listen-heading">
  <div class="lib-sheet">
    <h2 id="listen-heading" class="t-m">Listen</h2>
    <p class="meta">For this book. The narrator for all your books is in Settings.</p>
    <NarratorChoice {voice} {speed} {onvoice} {onspeed} />
    {#if onstart}
      <p class="body sheet-section">The narrator is one download of {megabytes(MODEL_BYTES)}, so use Wi-Fi. After that it reads offline.</p>
      <button
        type="button"
        class="lib-btn lib-btn-primary wide"
        onclick={() => {
          onstart();
          dialog?.close();
        }}>Download and listen</button
      >
    {/if}
    <p class="meta sheet-section">{CREDIT}</p>
    <button type="button" class="lib-btn lib-btn-quiet wide" onclick={() => dialog?.close()}>Close</button>
  </div>
</dialog>
