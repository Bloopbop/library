<script lang="ts">
  import { untrack } from 'svelte';
  import { HEARD, clipAt, clipNote, removeClip, saveClip, whereHeard } from '../audiobook/clips';
  import { BACK, ON, player } from '../audiobook/player.svelte';
  import type { Clip } from '../audiobook/types';
  import BookCover from '../components/BookCover.svelte';
  import ChaptersSheet from '../components/ChaptersSheet.svelte';
  import ClipSheet from '../components/ClipSheet.svelte';
  import Icon from '../components/Icon.svelte';
  import SpeedSheet from '../components/SpeedSheet.svelte';
  import { device } from '../lib/device';
  import { clock, lasting, refOf } from '../lib/format';
  import { forClaude } from '../lib/passages';
  import { href, router } from '../lib/router.svelte';
  import { app } from '../lib/state.svelte';

  // An audiobook, playing. It plays on when the reader goes to another page.
  let { slug }: { slug: string } = $props();

  const book = $derived(app.index?.book(slug));
  let sheet = $state.raw<{ name: 'chapters' | 'speed' } | { name: 'clip'; clip: Clip; saved: boolean } | null>(null);
  let opened = $state(false);
  $effect(() => {
    if (!book || untrack(() => opened)) return;
    const play = app.playNext;
    app.playNext = false;
    void player.open(slug, { title: book.title, author: book.author, cover: book.coverUrl }, play).then(() => (opened = true));
  });

  // As large as leaves the buttons on the screen.
  let height = $state(780);
  const coverWidth = $derived(Math.round(Math.max(104, Math.min(220, height / 6.5))));

  const { at, span, speed } = $derived({ at: player.at, span: player.span, speed: player.speed });
  /** Where a finger on the bar has it, until it's let go. */
  let sliding = $state<number | null>(null);
  const shown = $derived(sliding ?? at);
  const left = $derived((player.book?.seconds ?? 0) - shown);

  function goTo(seconds: number) {
    const before = player.at;
    void player.seek(seconds);
    app.say(`Moved to ${player.chapter?.title || clock(seconds)}`, () => void player.seek(before));
  }

  /** Playing waits while the clip is looked at, then goes on. */
  let waiting = false;
  function clipNow() {
    if (!player.book) return;
    waiting = player.playing;
    player.pause();
    sheet = { name: 'clip', clip: clipAt(player.book, player.at), saved: false };
  }
  function closeSheet() {
    sheet = null;
    if (waiting) player.play();
    waiting = false;
  }

  async function save(clip: Clip, sound?: Blob) {
    if (!book) return;
    player.changed(await saveClip(slug, clip, sound));
    await app.act('note', refOf(book), { body: clipNote(clip), progress: whereHeard(clip) }, { said: 'Passage saved', undone: () => void remove(clip) });
  }
  async function remove(clip: Clip) {
    player.changed(await removeClip(slug, clip.id));
  }
  async function copy({ text, thought, ...place }: Clip): Promise<boolean> {
    if (!book) return false;
    try {
      const words = { text, thought: [text && HEARD, thought].filter(Boolean).join('\n\n'), where: whereHeard(place) };
      await navigator.clipboard.writeText(forClaude(words, { ...refOf(book), finished: book.shelf === 'read' }));
      app.say('Copied. Paste it into a chat with Claude.');
      return true;
    } catch {
      app.say(`The ${device} didn't allow copying. Try again.`);
      return false;
    }
  }
</script>

<svelte:window bind:innerHeight={height} />

<div class="topbar">
  <button class="ibtn" onclick={() => router.back({ name: 'book', slug })} aria-label="Back"><Icon name="back" /></button>
  {#if player.book}<button class="ibtn" onclick={() => (sheet = { name: 'chapters' })} aria-label="Chapters and passages"><Icon name="contents" /></button>{/if}
</div>

{#if !book || (opened && !player.book)}
  <p class="empty">{book ? `No audiobook has been added for ${book.title} on this ${device}.` : "That book isn't in the vault any more."}</p>
  {#if book}<p class="center"><a class="acc" href={href({ name: 'book', slug })}>Go to its page</a></p>{/if}
{:else if player.book?.slug === slug}
  <article class="player pad" data-testid="player">
    <BookCover title={book.title} author={book.author} slug={book.slug} spineColor={book.spineColor} coverUrl={book.coverUrl} width={coverWidth} />
    <div class="center">
      <h1 class="t-m">{book.title}</h1>
      <p class="meta">{book.author}</p>
    </div>

    <div class="along">
      <p class="label clip" data-testid="chapter">{player.chapter?.title ?? ''}</p>
      <input
        type="range"
        min={span.from}
        max={span.to}
        step="1"
        value={shown}
        aria-label="Place in {player.chapter ? 'the chapter' : 'the book'}"
        aria-valuetext={clock(shown - span.from)}
        oninput={(e) => (sliding = e.currentTarget.valueAsNumber)}
        onchange={(e) => (void player.seek(e.currentTarget.valueAsNumber), (sliding = null))}
      />
      <p class="meta times"><span data-testid="at">{clock(shown - span.from)}</span><span>{clock(span.to - shown)} left</span></p>
    </div>

    <div class="controls">
      <button class="ibtn again" onclick={player.back} aria-label="Back {BACK} seconds"><Icon name="again" size={36} /><span aria-hidden="true">{BACK}</span></button>
      <button class="ibtn play" onclick={player.toggle} aria-label={player.playing ? 'Pause' : 'Play'}><Icon name={player.playing ? 'pause' : 'play'} size={32} /></button>
      <button class="ibtn again" onclick={player.on} aria-label="On {ON} seconds"><Icon name="ahead" size={36} /><span aria-hidden="true">{ON}</span></button>
    </div>
    {#if player.failed}<p class="notice" role="alert">{player.failed}</p>{/if}

    <button class="lib-btn lib-btn-secondary wide" onclick={clipNow} disabled={at < 1}>Save the last 30 seconds</button>
    <button class="lib-btn wide" onclick={() => (sheet = { name: 'speed' })} data-testid="speed">
      Speed {speed}× · {player.sleepIn === null ? 'Sleep timer' : `Stops in ${lasting(player.sleepIn)}`}
    </button>
    <p class="meta center" data-testid="left">{!player.ready && !player.failed ? 'Opening the recording…' : left < 1 ? 'The end of the book' : `${lasting(left / speed)} left in the book${speed === 1 ? '' : ` at ${speed}×`}`}</p>
  </article>
{:else}
  <p class="empty">Opening the audiobook…</p>
{/if}

{#if sheet?.name === 'chapters' && player.book}
  <ChaptersSheet book={player.book} current={player.chapter} ongo={goTo} onclip={(clip) => (sheet = { name: 'clip', clip, saved: true })} onclose={() => sheet?.name === 'chapters' && closeSheet()} />
{:else if sheet?.name === 'speed'}
  <SpeedSheet onclose={closeSheet} />
{:else if sheet?.name === 'clip' && player.book}
  {@const { clip, saved } = sheet}
  <ClipSheet book={player.book} {clip} {saved} onsave={save} oncopy={copy} onremove={() => remove(clip)} ongo={() => goTo(clip.from)} onclose={closeSheet} />
{/if}
