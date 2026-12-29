<script lang="ts">
  import { APPS, libraryAt, USUAL, type AppId, type Library } from '../lib/borrow';
  import { device } from '../lib/device';
  import { app } from '../lib/state.svelte';

  // The reader's libraries, and the apps they borrow and play from. Kept on this phone.
  const libraries = $derived(app.prefs.libraries ?? []);
  const apps = $derived(app.prefs.apps ?? USUAL);
  let adding = $state(false);
  let address = $state('');
  let name = $state('');
  let problem = $state('');

  const same = (a: Library, b: Library) => a.kind === b.kind && a.key === b.key;

  async function add(event: SubmitEvent) {
    event.preventDefault();
    const library = libraryAt(address, name);
    if (!library) return void (problem = "That isn't a library's address in Libby, OverDrive or cloudLibrary.");
    await app.setPrefs({ libraries: [...libraries.filter((l) => !same(l, library)), library] });
    address = name = problem = '';
    adding = false;
  }
  const remove = (library: Library) => app.setPrefs({ libraries: libraries.filter((l) => !same(l, library)) });
  const choose = (id: AppId, on: boolean) => app.setPrefs({ apps: [...apps.filter((a) => a !== id), ...(on ? [id] : [])] });
</script>

<section class="card block-card" data-testid="borrow-card">
  <h2 class="label">Where you borrow and play</h2>
  <p class="meta">Every book's page gets a link that looks for it in each of these, in its app if this {device} has it.</p>
  {#each libraries as library (library.kind + library.key)}
    <p class="between-line"><span>{library.name} <span class="meta">{library.kind === 'libby' ? 'Libby' : 'cloudLibrary'}</span></span> <button class="linkish" onclick={() => remove(library)} aria-label="Remove {library.name}">Remove</button></p>
  {/each}
  {#if adding || !libraries.length}
    <form class="wide" onsubmit={add}>
      <label class="field">
        <span class="label">Your library's address</span>
        <input type="text" inputmode="url" bind:value={address} autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="yourlibrary.overdrive.com" />
      </label>
      <p class="meta">Its page at libbyapp.com, its overdrive.com site, or its page at ebook.yourcloudlibrary.com. Its own website usually links to one of them.</p>
      <label class="field">
        <span class="label">What to call it <span class="meta">(optional)</span></span>
        <input type="text" bind:value={name} autocomplete="off" maxlength="24" />
      </label>
      {#if problem}<p class="notice" role="alert">{problem}</p>{/if}
      <button type="submit" class="lib-btn" disabled={!address.trim()}>Add library</button>
    </form>
  {:else}
    <button class="lib-btn" onclick={() => (adding = true)}>Add another library</button>
  {/if}
  <fieldset class="field">
    <legend class="label">Apps</legend>
    {#each Object.entries(APPS) as [id, { name }] (id)}
      <label class="radio"><input type="checkbox" checked={apps.includes(id as AppId)} onchange={(e) => choose(id as AppId, e.currentTarget.checked)} /> {name}</label>
    {/each}
  </fieldset>
</section>
