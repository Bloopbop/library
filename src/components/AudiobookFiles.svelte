<script lang="ts">
  import { adding } from '../audiobook/adding.svelte';
  import { removeSound, whereHeard } from '../audiobook/clips';
  import { player } from '../audiobook/player.svelte';
  import { chapterAt, type Audiobook } from '../audiobook/types';
  import { device } from '../lib/device';
  import { lasting, megabytes, plural } from '../lib/format';
  import { percent } from '../lib/passages';
  import { href } from '../lib/router.svelte';
  import { app } from '../lib/state.svelte';
  import { audiobooks } from '../lib/store';
  import { allowSound } from '../narrator/allow';
  import type { Book } from '../lib/types';
  import Icon from './Icon.svelte';

  // A book page's audiobook: play it, or add its files from this phone.
  let { book }: { book: Book } = $props();

  let audiobook = $state.raw<Audiobook>();
  let removing = $state(false);
  let picker = $state<HTMLInputElement>();
  const busy = $derived(adding.slug === book.slug);
  $effect(() => {
    if (!busy) void audiobooks.get(book.slug).then((a) => (audiobook = a));
  });
  const at = $derived(player.book?.slug === book.slug ? player.at : (audiobook?.at ?? 0));

  async function add(files: FileList | null) {
    if (!files?.length) return;
    if (player.book?.slug === book.slug) player.close();
    const added = await adding.add(book.slug, [...files]);
    if (picker) picker.value = '';
    if (added) app.say(`Audiobook added: ${lasting(added.seconds)}${added.chapters.length > 1 ? `, ${plural(added.chapters.length, 'chapter')}` : ''}`);
  }

  async function remove() {
    removing = false;
    audiobook = await removeSound(book.slug);
    player.changed(audiobook);
    app.say(`Removed from this ${device}. Your place and passages are kept.`);
  }
</script>

<div class="pad open-book" data-testid="audiobook">
  <!-- Wide, as phones disagree about what kind of file an .m4b is. What it really holds is looked at. -->
  <input bind:this={picker} type="file" multiple hidden accept="audio/*,.mp3,.m4a,.m4b,application/octet-stream" onchange={(e) => add(e.currentTarget.files)} data-testid="audiobook-files" />
  {#if busy}
    <p class="meta" role="status">{adding.doing === 'looking' ? `Looking through the audiobook's files${adding.done ? `, ${percent(adding.done)}` : '…'}` : `Keeping it on this ${device}…`}</p>
    <progress value={adding.doing === 'looking' ? adding.done : undefined} aria-label="Adding the audiobook"></progress>
  {:else if audiobook?.tracks.length}
    <a class="lib-btn" href={href({ name: 'listen', slug: book.slug })} onclick={() => (allowSound(), (app.playNext = true))}><Icon name="audiobook" /> Play the audiobook</a>
    {#if removing}
      <p class="notice">This frees {megabytes(audiobook.bytes)}. To hear it again, you'd add the files again.</p>
      <div class="row">
        <button class="lib-btn lib-btn-secondary" onclick={remove}>Remove it</button>
        <button class="lib-btn lib-btn-quiet" onclick={() => (removing = false)}>Keep</button>
      </div>
    {:else}
      <p class="meta file-line">
        <span>{at > 1 ? whereHeard({ chapter: chapterAt(audiobook.chapters, at)?.title ?? '', from: at }) : lasting(audiobook.seconds)} · {megabytes(audiobook.bytes)} on this {device}</span>
        <button class="linkish" onclick={() => (removing = true)}>Remove</button>
      </p>
      {#if audiobook.tracks.length > 1}<p class="meta">It's in {audiobook.tracks.length} parts that couldn't be joined, so with the screen off it may stop between them.</p>{/if}
    {/if}
  {:else}
    <button class="lib-btn" disabled={!!adding.slug} onclick={() => picker?.click()}><Icon name="audiobook" /> Add an audiobook</button>
    <p class="meta">From files on this {device}: MP3, M4B or M4A. Choose all of a book's files together.{#if audiobook?.at}{' '}Your place is kept.{/if}</p>
  {/if}
  {#if adding.failed.slug === book.slug}<p class="notice" role="alert">{adding.failed.why}</p>{/if}
</div>
