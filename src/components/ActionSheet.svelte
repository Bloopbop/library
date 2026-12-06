<script lang="ts">
  import { untrack } from 'svelte';
  import { app, type Ask } from '../lib/state.svelte';
  import BookCover from './BookCover.svelte';
  import RatingControl from './RatingControl.svelte';
  import { pendingRating } from '../lib/views';

  // One sheet for every action that asks something first. Watch and hold go straight out.
  let { ask }: { ask: Ask } = $props();
  // App.svelte keys the sheet on its request and clears it as the sheet closes, so read it once.
  const request = untrack(() => ask);

  const COPY = {
    pass: { heading: 'Not for me', submit: 'Pass on it', words: '' },
    start: { heading: 'Start reading', submit: 'Start reading', words: 'First thoughts (optional)' },
    note: { heading: 'A note while reading', submit: 'Send the note', words: 'What struck you' },
    finish: { heading: 'Finished', submit: 'Send to the vault', words: 'A few words for Claude (optional)' },
    abandon: { heading: 'Stop reading', submit: 'Stop reading', words: 'Why you stopped (optional)' },
    add: { heading: 'Want to read', submit: 'Add to To read', words: 'Why it caught your eye (optional)' },
    read: { heading: 'Read it before', submit: 'Send to the vault', words: 'When you read it, and what stayed (optional)' },
    rate: { heading: 'Rate it', submit: 'Send the rating', words: 'A few words (optional)' },
  } as const;
  type Asked = keyof typeof COPY;

  const action = request.action as Asked;
  const copy = COPY[action];
  const book = app.index?.find(request.ref).find((s) => 'book' in s);
  const shown = book && 'book' in book ? book.book : null;

  let dialog = $state<HTMLDialogElement>();
  let words = $state('');
  let progress = $state('');
  let reason = $state('');
  // Changing a rating starts from the one the book has, or the one on its way.
  let rating = $state<number | null>(action === 'rate' && shown ? (pendingRating(shown) ?? shown.rating) : null);
  const headingText = action === 'rate' && shown?.rating != null ? 'Change rating' : copy.heading;
  let outcome = $state<'dnf' | 'delete'>('dnf');
  let sending = $state(false);

  /** One-word reasons: the ones used most in dismissed.csv, then a few common ones. */
  const reasons = $derived.by(() => {
    const counts = new Map<string, number>();
    for (const d of app.vault?.dismissed ?? []) {
      const r = d.reason.trim().toLowerCase();
      if (r && r !== '—' && r !== '-' && !/\s/.test(r) && !r.includes('-')) counts.set(r, (counts.get(r) ?? 0) + 1);
    }
    const used = [...counts].sort((a, b) => b[1] - a[1]).map(([r]) => r);
    return [...new Set([...used, 'tone', 'premise', 'genre', 'author', 'length'])].slice(0, 6);
  });

  let heading = $state<HTMLElement>();
  let textarea = $state<HTMLTextAreaElement>();

  // Open as a sheet. Focus the heading so the keyboard stays down until a field is tapped; a note goes straight to its text.
  $effect(() => {
    if (dialog && !dialog.open) dialog.showModal();
    if (action === 'note') textarea?.focus();
    else heading?.focus();
  });

  const canSend = $derived(!sending && (action !== 'note' || words.trim().length > 0) && (action !== 'rate' || rating != null));

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!canSend) return;
    sending = true;
    const extra: Record<string, unknown> = { body: words };
    if (action === 'pass' && reason.trim()) extra.reason = reason.trim().split(/\s+/)[0].toLowerCase();
    if ((action === 'finish' || action === 'read' || action === 'rate') && rating != null) extra.rating = rating;
    if (action === 'abandon') extra.outcome = outcome;
    if (action === 'note' && progress.trim()) extra.progress = progress.trim();
    // Close the dialog first, so focus goes back to the button that opened it.
    dialog?.close();
    app.ask = null;
    await app.act(request.action, request.ref, extra);
  }
</script>

<dialog class="sheet" bind:this={dialog} onclose={() => (app.ask = null)} aria-labelledby="ask-heading">
  <form class="lib-sheet" onsubmit={submit}>
    <div class="sheet-head">
      <BookCover
        title={request.ref.title}
        author={request.ref.author}
        slug={request.ref.slug || shown?.slug || ''}
        spineColor={shown?.spineColor ?? ''}
        coverUrl={shown?.coverUrl ?? ''}
        width={56}
      />
      <div>
        <h2 id="ask-heading" class="t-m" tabindex="-1" bind:this={heading}>{headingText}</h2>
        <p class="meta">{request.ref.title}{#if request.ref.author}{' '}· {request.ref.author}{/if}</p>
      </div>
    </div>

    {#if action === 'pass'}
      <label class="field">
        <span class="label">One word on why <span class="meta">(optional)</span></span>
        <input type="text" bind:value={reason} maxlength="24" autocomplete="off" autocapitalize="none" />
      </label>
      <div class="row chip-row" role="group" aria-label="Reasons you've used">
        {#each reasons as r (r)}
          <button type="button" class="lib-chip" aria-pressed={reason === r} onclick={() => (reason = reason === r ? '' : r)}>{r}</button>
        {/each}
      </div>
      <p class="meta">Claude won't suggest it again.</p>
    {/if}

    {#if action === 'finish' || action === 'read' || action === 'rate'}
      <RatingControl bind:value={rating} />
    {/if}

    {#if action === 'abandon'}
      <fieldset class="field">
        <legend class="label">What should Claude do with it?</legend>
        <label class="radio"><input type="radio" bind:group={outcome} value="dnf" /> Shelve it as unfinished</label>
        <label class="radio"><input type="radio" bind:group={outcome} value="delete" /> Remove it, as if never started</label>
      </fieldset>
    {/if}

    {#if action === 'note'}
      <label class="field">
        <span class="label">Where you are <span class="meta">(optional)</span></span>
        <input type="text" bind:value={progress} placeholder="through Part II" maxlength="80" />
      </label>
    {/if}

    {#if copy.words}
      <label class="field">
        <span class="label">{copy.words}</span>
        <textarea bind:value={words} bind:this={textarea} rows="3"></textarea>
      </label>
    {/if}

    <button type="submit" class="lib-btn lib-btn-primary wide" disabled={!canSend}>{copy.submit}</button>
    <button type="button" class="lib-btn lib-btn-quiet wide" onclick={() => dialog?.close()}>Cancel</button>
    <p class="meta center">Claude files it at the start of your next session.</p>
  </form>
</dialog>
