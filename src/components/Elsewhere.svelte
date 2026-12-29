<script lang="ts">
  import { placesFor, USUAL } from '../lib/borrow';
  import { href } from '../lib/router.svelte';
  import { app } from '../lib/state.svelte';
  import type { Book } from '../lib/types';
  import Icon from './Icon.svelte';

  // Where else a book can be had: links that look for it in the reader's libraries and apps.
  let { book }: { book: Book } = $props();
  const libraries = $derived(app.prefs.libraries ?? []);
  const places = $derived(placesFor(book, libraries, app.prefs.apps ?? USUAL));
</script>

<section class="pad elsewhere" data-testid="elsewhere">
  <h2 class="label">Borrow or play it</h2>
  <div class="row">
    <!-- Libby and the others open their own app from these, when it's installed. -->
    {#each places as { name, url } (url)}<a class="lib-chip" href={url} target="_blank" rel="noopener noreferrer" aria-label="Look for it in {name}">{name} <Icon name="external" /></a>{/each}
    {#if !libraries.length}<a class="lib-chip" href={href({ name: 'settings' })}>Add your library</a>{/if}
  </div>
</section>
