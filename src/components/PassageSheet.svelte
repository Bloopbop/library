<script lang="ts">
  import { whereIn, type Passage } from '../lib/passages';

  // A passage to save, with room for a thought; or one saved before, to copy or take off the page.
  let {
    passage,
    saved,
    onsave,
    oncopy,
    onremove,
    onclose,
  }: {
    passage: Passage;
    saved: boolean;
    onsave: (thought: string) => void;
    oncopy: () => void;
    onremove: () => void;
    onclose: () => void;
  } = $props();

  let dialog = $state<HTMLDialogElement>();
  let heading = $state<HTMLElement>();
  let thought = $state('');
  // The heading takes the focus, so the keyboard stays down until the field is tapped.
  $effect(() => {
    dialog?.showModal();
    heading?.focus();
  });

  function finish(then: () => void) {
    dialog?.close();
    then();
  }
</script>

<dialog class="sheet" bind:this={dialog} {onclose} aria-labelledby="passage-heading">
  <form
    class="lib-sheet"
    onsubmit={(event) => {
      event.preventDefault();
      finish(() => onsave(thought));
    }}
  >
    <h2 id="passage-heading" class="t-m" tabindex="-1" bind:this={heading}>{saved ? 'Passage' : 'Save this passage'}</h2>
    <p class="meta">{whereIn(passage)}</p>
    <blockquote class="passage-words">{passage.text}</blockquote>
    {#if saved}
      {#if passage.thought}<p class="body sheet-section">{passage.thought}</p>{/if}
      <button type="button" class="lib-btn lib-btn-primary wide" onclick={() => finish(oncopy)}>Copy for Claude</button>
      <button type="button" class="lib-btn lib-btn-quiet wide" onclick={() => finish(onremove)}>Remove the highlight</button>
      <p class="meta center">This takes it off the page. The note sent to the vault stays.</p>
    {:else}
      <label class="field">
        <span class="label">A thought <span class="meta">(optional)</span></span>
        <textarea bind:value={thought} rows="3"></textarea>
      </label>
      <button type="submit" class="lib-btn lib-btn-primary wide">Send to the vault</button>
      <button type="button" class="lib-btn lib-btn-quiet wide" onclick={() => dialog?.close()}>Cancel</button>
      <p class="meta center">Claude files it at the start of your next session.</p>
    {/if}
  </form>
</dialog>
