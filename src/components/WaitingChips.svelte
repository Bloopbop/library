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

  let busy = $state('');
  async function takeBack(w: Waiting) {
    busy = w.key;
    await app.takeBack(w);
    busy = '';
  }
</script>

{#if notes.length}
  <div class="chips">
    {#each notes as w (w.key)}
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
