<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import { deviceCheck, type CheckResult } from '../lib/check';
  import { device } from '../lib/device';
  import { ago, megabytes, plural } from '../lib/format';
  import { onMount } from 'svelte';
  import { parseRepo } from '../lib/github';
  import { percent } from '../lib/passages';
  import { app, message } from '../lib/state.svelte';
  import { isPdf } from '../lib/book-files';
  import { audiobooks, copies, type Prefs } from '../lib/store';
  import { canWriteDown, SPEECH_BYTES, SPEECH_CREDIT, speechFiles } from '../audiobook/speech';
  import BorrowCard from '../components/BorrowCard.svelte';
  import NarratorChoice from '../components/NarratorChoice.svelte';
  import { narratorFiles } from '../narrator/files';
  import { describe, forClaude, lastListened } from '../narrator/last';
  import { Listening } from '../narrator/listening.svelte';
  import { sampleScript } from '../narrator/script';
  import { CREDIT, MODEL, MODEL_BYTES, voiceOf } from '../narrator/voices';
  import { canReadPhotos, PRINT_BYTES, PRINT_CREDIT, printFiles } from '../photo/model';

  const settings = $derived(app.settings);

  let editing = $state(false);
  let repoInput = $state('');
  let tokenInput = $state('');
  let vaultName = $state('');
  let formError = $state('');
  let saving = $state(false);
  let checking = $state(false);
  let checks = $state.raw<CheckResult[]>([]);
  let confirmForget = $state(false);

  const pdfs = $derived((app.vault?.bookFiles ?? []).filter((f) => isPdf(f.path)).length);
  const epubs = $derived((app.vault?.bookFiles.length ?? 0) - pdfs);
  let kept = $state.raw({ count: 0, bytes: 0 });
  async function countKept() {
    const all = await copies.all();
    kept = { count: all.length, bytes: all.reduce((sum, e) => sum + e.file.size, 0) };
  }
  void countKept();
  async function removeKept() {
    for (const { sha } of await copies.all()) await copies.delete(sha);
    await countKept();
  }

  // --- Audiobooks
  let heard = $state.raw({ count: 0, bytes: 0 });
  let writesDown = $state(false);
  async function countAudiobooks() {
    const all = (await audiobooks.all()).filter((a) => a.tracks.length);
    heard = { count: all.length, bytes: all.reduce((sum, a) => sum + a.bytes, 0) };
    writesDown = await canWriteDown();
  }
  void countAudiobooks();
  async function removeSpeech() {
    await speechFiles.remove();
    await countAudiobooks();
  }

  // --- Photos of pages
  let readsPhotos = $state(false);
  const checkPhotos = async () => (readsPhotos = await canReadPhotos());
  void checkPhotos();
  async function removePhotos() {
    await printFiles.remove();
    await checkPhotos();
  }

  // --- The narrator
  const voice = $derived(voiceOf(app.prefs.narrator));
  const speed = $derived(app.prefs.speed ?? 1);
  let narratorKept = $state(false);
  let sample = $state.raw<Listening>();
  let last = $state.raw(lastListened());
  const checkNarrator = async () => (narratorKept = await narratorFiles.has(Object.values(MODEL)));
  void checkNarrator();
  onMount(() => () => sample?.close());

  function hear() {
    // H. G. Wells, The War of the Worlds, 1898.
    const { first, script } = sampleScript([
      'The night was warm, and I was thirsty.',
      'Looking through the telescope, one saw a circle of deep blue and the little round planet swimming in the field.',
      'It seemed such a little thing, so bright and small and still.',
    ]);
    sample = new Listening({ script, voice: voice.id, speed, title: voice.name, author: 'Library', sample: true, onend: () => ((sample = undefined), void checkNarrator()) });
    void sample.start(first);
  }
  function stopSample() {
    sample?.close();
    sample = undefined;
    void checkNarrator();
  }
  async function chooseNarrator(narrator: string) {
    await app.setPrefs({ narrator });
    sample?.setVoice(narrator);
  }
  async function chooseSpeed(next: number) {
    await app.setPrefs({ speed: next });
    sample?.setSpeed(next);
  }
  async function removeNarrator() {
    stopSample();
    await narratorFiles.remove();
    await checkNarrator();
  }

  const unsent = $derived(app.outbox.filter((i) => i.state !== 'sent'));
  const books = $derived(app.vault?.books ?? []);
  const THEMES: { value: Prefs['theme']; label: string }[] = [
    { value: 'auto', label: `Match ${device}` },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ];

  function edit() {
    repoInput = settings ? `${settings.owner}/${settings.repo}` : '';
    vaultName = settings?.obsidianVault ?? '';
    tokenInput = '';
    formError = '';
    editing = true;
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    const repo = parseRepo(repoInput);
    if (!repo) {
      formError = 'Enter the vault repository as owner/name, as in its GitHub address.';
      return;
    }
    const token = tokenInput.trim() || settings?.token || '';
    if (!token) {
      formError = 'Paste the token from GitHub.';
      return;
    }
    if (/\s/.test(token)) {
      formError = 'The token has a space in it. Copy it again from GitHub.';
      return;
    }
    saving = true;
    formError = '';
    try {
      await app.saveSettings({ ...repo, token, obsidianVault: vaultName.trim() });
      editing = false;
      tokenInput = '';
    } catch (error) {
      formError = message(error);
    } finally {
      saving = false;
    }
  }

  async function runCheck() {
    if (!settings) return;
    checking = true;
    checks = [];
    try {
      checks = await deviceCheck(settings);
    } finally {
      checking = false;
    }
  }

  async function forget() {
    await app.forget();
    confirmForget = false;
    checks = [];
    last = null;
    edit();
  }
</script>

{#if !settings || editing}
  <header class="hdr">
    <div>
      {#if !settings}<p class="meta">Welcome</p>{/if}
      <h1 class="t-xl">{settings ? 'Vault' : 'Library'}</h1>
    </div>
  </header>
  <section class="pad setup">
    {#if !settings}
      <p class="body">
        Library reads your reading vault from GitHub and leaves Claude a short note in its inbox for each thing you do here. Claude files
        them at the start of your next session.
      </p>
    {/if}
    <form onsubmit={save}>
      <label class="field">
        <span class="label">Vault repository <span class="meta">(owner/name)</span></span>
        <input type="text" bind:value={repoInput} autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="owner/vault" />
      </label>
      <label class="field">
        <span class="label">{settings ? 'New token' : 'GitHub token'}{#if settings}{' '}<span class="meta">(leave empty to keep the current one)</span>{/if}</span>
        <input type="password" bind:value={tokenInput} autocomplete="off" spellcheck="false" placeholder="github_pat_…" />
      </label>
      <p class="meta">
        Use a fine-grained token limited to the vault repository, with Contents: Read and write. It stays on this {device} and is only ever sent to
        GitHub.
        <a class="acc" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">Make one on GitHub</a>
      </p>
      <label class="field">
        <span class="label">The vault's name in Obsidian <span class="meta">(optional)</span></span>
        <input type="text" bind:value={vaultName} autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="obsidian_books" />
      </label>
      <p class="meta">With it, each book's page gets an Open in Obsidian link.</p>
      {#if formError}<p class="notice" role="alert">{formError}</p>{/if}
      <button class="lib-btn lib-btn-primary wide" type="submit" disabled={saving}>{saving ? 'Connecting…' : settings ? 'Save' : 'Connect'}</button>
      {#if settings}<button class="lib-btn lib-btn-quiet wide" type="button" onclick={() => (editing = false)}>Cancel</button>{/if}
    </form>
  </section>
{/if}

{#if settings && !editing}
  <header class="hdr">
    <h1 class="t-xl">Settings</h1>
    <button class="ibtn is-soft" class:spin={app.syncing} onclick={() => app.syncNow()} disabled={app.syncing} aria-label="Sync now" data-testid="sync"><Icon name="sync" /></button>
  </header>

  <section class="card block-card">
    <h2 class="label">Vault</h2>
    <p class="body"><strong>{settings.owner}/{settings.repo}</strong>{#if app.vault?.branch}{' '}· {app.vault.branch}{/if}</p>
    {#if settings.obsidianVault}<p class="meta">In Obsidian: {settings.obsidianVault}</p>{/if}
    <p class="meta" data-testid="vault-summary">
      {#if app.vault?.syncedAt}Synced {ago(app.vault.syncedAt)}: {plural(books.filter((b) => b.shelf === 'read').length, 'book')} read,
        {books.filter((b) => b.shelf === 'to-read').length} to read, {books.filter((b) => b.shelf === 'reading').length} on the desk,
        {plural(app.vault.feed.length, 'scout pick')}.{:else}Not synced yet.{/if}
    </p>
    {#each app.vault?.problems ?? [] as problem, i (i)}<p class="notice">{problem}</p>{/each}
    <button class="lib-btn" onclick={edit}>Change vault or token</button>
  </section>

  <section class="card block-card">
    <h2 class="label">Appearance</h2>
    <div class="lib-seg" role="group" aria-label="Appearance">
      {#each THEMES as t (t.value)}
        <button type="button" aria-pressed={app.prefs.theme === t.value} onclick={() => app.setTheme(t.value)}>{t.label}</button>
      {/each}
    </div>
  </section>

  <section class="card block-card" data-testid="books-card">
    <h2 class="label">Books to read here</h2>
    {#if app.vault?.bookFiles.length}
      <p class="body">{[plural(epubs, 'EPUB'), plural(pdfs, 'PDF')].filter((n) => !n.startsWith('0')).join(' and ')} in the vault's raw folder.</p>
    {:else}
      <p class="meta">None yet. Add an EPUB or a PDF to the vault's raw folder, and its book page gets an Open the book button.</p>
    {/if}
    {#if kept.count}
      <p class="meta">{plural(kept.count, 'book')} kept on this {device}, {megabytes(kept.bytes)}. Removing the copies keeps your place and passages.</p>
      <button class="lib-btn" onclick={removeKept}>Remove the copies</button>
    {/if}
  </section>

  <section class="card block-card" data-testid="audiobooks-card">
    <h2 class="label">Audiobooks</h2>
    <p class="meta">
      {heard.count ? `${plural(heard.count, 'audiobook')} on this ${device}, ${megabytes(heard.bytes)}. Each can be removed on its book page.` : 'Add one on its book page, from files you own.'}
      They stay on this {device}: they're too large for the vault.
    </p>
    <p class="meta">
      Library can write down the last 30 seconds of one, without the sound leaving this {device}.
      {writesDown ? `The download for that takes ${megabytes(SPEECH_BYTES)}.` : `The first time, it downloads ${megabytes(SPEECH_BYTES)}, so use Wi-Fi.`}
    </p>
    {#if writesDown}<button class="lib-btn lib-btn-quiet" onclick={removeSpeech}>Remove that download</button>{/if}
  </section>

  <BorrowCard />

  <section class="card block-card" data-testid="photos-card">
    <h2 class="label">Photos of pages</h2>
    <p class="meta">
      Save a passage, on a book's page, can read the words in a photo of a paper page. The photo never leaves this {device}, and isn't kept.
      {readsPhotos ? `The download for that takes ${megabytes(PRINT_BYTES)}.` : `The first time, it downloads ${megabytes(PRINT_BYTES)}, so use Wi-Fi.`}
    </p>
    {#if readsPhotos}<button class="lib-btn lib-btn-quiet" onclick={removePhotos}>Remove that download</button>{/if}
  </section>

  <section class="card block-card" data-testid="narrator-card">
    <h2 class="label">Listening</h2>
    <p class="meta">
      Reads your books aloud, with the screen off too. While you listen, you can choose another narrator or speed for that book.
      {narratorKept ? `On this ${device}, ${megabytes(MODEL_BYTES)}.` : `The first time, it downloads ${megabytes(MODEL_BYTES)}, so use Wi-Fi.`}
    </p>
    <NarratorChoice voice={voice.id} {speed} onvoice={chooseNarrator} onspeed={chooseSpeed} />
    {#if sample && !sample.failed}
      <button class="lib-btn" onclick={stopSample}>Stop</button>
      {#if sample.doing === 'getting' && sample.got < 1}<progress value={sample.got} aria-label="Getting the narrator"></progress>{/if}
    {:else}
      <button class="lib-btn" onclick={hear}>Hear {voice.name}</button>
    {/if}
    <p class="meta" role="status">
      {#if sample?.failed}{sample.failed}{:else if sample}{sample.doing === 'reading' ? 'Reading a few lines.' : sample.doing === 'making' ? 'Making the first words…' : sample.got > 0 && sample.got < 1 ? `Getting the narrator, ${percent(sample.got)}` : 'Getting ready…'}{/if}
    </p>
    {#if last}
      <h3 class="label">Last time you listened</h3>
      <div class="meta" data-testid="last-listened">{#each describe(last) as line (line)}<p>{line}</p>{:else}<p>It stopped before the first words.</p>{/each}</div>
      <button class="lib-btn" onclick={() => last && app.copy(forClaude(last))}><Icon name="copy" /> Copy for Claude</button>
    {/if}
    {#if narratorKept && !sample}<button class="lib-btn lib-btn-quiet" onclick={removeNarrator}>Remove the download</button>{/if}
  </section>

  <section class="card block-card">
    <h2 class="label">Notes for Claude</h2>
    {#if unsent.length}<p class="body">{plural(unsent.length, 'note')} on this {device}, not sent yet.</p>{:else}<p class="meta">Everything has been sent.</p>{/if}
    <p class="meta">{plural(app.waiting.length, 'note')} waiting for Claude in all. Each disappears once Claude has filed it.</p>
  </section>

  <section class="card block-card">
    <h2 class="label">Device check</h2>
    <p class="meta">Reads the vault, writes and removes a small check file, and tests the barcode reader and book lookups.</p>
    <button class="lib-btn" onclick={runCheck} disabled={checking}>{checking ? 'Checking…' : 'Run the check'}</button>
    {#if checks.length}
      <ul class="checks" data-testid="checks">
        {#each checks as c (c.name)}
          <li class={c.status}><strong>{c.status === 'pass' ? '✓' : c.status === 'warn' ? '!' : '✗'} {c.name}</strong><br /><span class="meta">{c.detail}</span></li>
        {/each}
      </ul>
    {/if}
  </section>

  <section class="card block-card">
    <h2 class="label">About</h2>
    <p class="meta">Library, version {__APP_VERSION__}. It talks only to GitHub, for the vault, and Open Library, for book details and covers. The narrator, and what writes down speech and reads photos, are downloaded from Hugging Face. {CREDIT} {SPEECH_CREDIT} {PRINT_CREDIT} Open Library's data is free to reuse (CC0).</p>
    {#if confirmForget}
      <p class="notice">This deletes the token, the cached vault, any unsent notes, and the books, audiobooks, places and passages kept on this {device}. The vault itself isn't touched.</p>
      <div class="row">
        <button class="lib-btn lib-btn-secondary" onclick={forget}>Forget it</button>
        <button class="lib-btn lib-btn-quiet" onclick={() => (confirmForget = false)}>Keep</button>
      </div>
    {:else}
      <button class="lib-btn lib-btn-quiet" onclick={() => (confirmForget = true)}>Forget this vault on this {device}</button>
    {/if}
  </section>
{/if}
