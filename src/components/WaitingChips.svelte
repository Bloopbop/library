<script lang="ts">
  import { half } from '../lib/format';
  import { ACTION_LABELS } from '../lib/notes';
  import { app, type Waiting } from '../lib/state.svelte';
  import Icon from './Icon.svelte';

  // Notes sent to the vault's inbox/ that Claude hasn't filed yet, each with a way to take it back.
  let { notes, showTitle = false }: { notes: Waiting[]; showTitle?: boolean } = $props();

  const STATE: Record<Waiting['state'], string> = {
    queued: 'not sent yet',
    failed: 'not sent',
    sent: 'sent to the vault',
    waiting: 'waiting for Claude',
  };

  // Reading can leave a row of notes for one book. More than two share a chip until it's opened.
  let open = $state(false);
  const plain = $derived(showTitle ? [] : notes.filter((w) => w.note.action === 'note' && !w.error));
  const folded = $derived(!open && plain.length > 2);
  const shown = $derived(folded ? notes.filter((w) => !plain.includes(w)) : notes);

  let busy = $state('');
  async function takeBack(w: Waiting) {
    busy = w.key;
    await app.takeBack(w);
    busy = '';
  }
</script>

{#if notes.length}
  <div class="chips">
    {#if folded}
      <span class="lib-wait" data-testid="waiting">
        <Icon name="clock" size={16} />
        <span>{plain.length} notes · on their way to Claude</span>
        <button type="button" onclick={() => (open = true)}>Show</button>
      </span>
    {/if}
    {#each shown as w (w.key)}
      <span class="lib-wait" class:is-queued={w.state === 'queued' || w.state === 'failed'} data-testid="waiting">
        <Icon name={w.state === 'queued' || w.state === 'failed' ? 'sync' : 'clock'} size={16} />
        <span>
          {#if showTitle}{w.note.title} · {/if}{ACTION_LABELS[w.note.action]}{#if w.note.rating != null}, {half(w.note.rating)}{/if}
          · {STATE[w.state]}
        </span>
        <button type="button" disabled={busy === w.key} onclick={() => takeBack(w)}>{w.state === 'waiting' || w.state === 'sent' ? 'Undo' : 'Cancel'}</button>
      </span>
      {#if w.error}<p class="meta error-text">{w.error}</p>{/if}
    {/each}
  </div>
{/if}
