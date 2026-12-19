# CLAUDE.md — Library

A phone app for the reader's Obsidian reading vault, **obsidian_books**, kept
on GitHub as the private `book_brain` repository and looked after by Claude.
The app reads the vault from GitHub with a fine-grained token kept on the
phone. It shows the shelves (desk, to read with a filter for books on hand,
read with 1–10 ratings, passed), the scout's picks, and a barcode scanner. Each action becomes a short
note in the vault's `inbox/`, for Claude to file. The app has no recommender of
its own and never edits the wiki.

It is a Svelte 5 and TypeScript web app, built with Vite and installed from
GitHub Pages (`/library/`). It's used in Chrome on an Android phone (a Galaxy
S24, 360 × 780 CSS pixels). It replaces the Screening Room app
(`Bloopbop/screening-room`), whose data code it carries over.

## How we work

- The owner tests on the phone and merges. Work on a branch and open one pull
  request per change; never push to `main`. Merging redeploys the site, and
  the installed app updates itself.
- Before opening a pull request, run `npm run check`, `npm test` and the
  browser test (`tests/e2e/README.md`). Say in the pull request what ran and
  how many checks passed.
- `docs/status.md` lists what is waiting on someone. Keep it current.
- For any question about this codebase, call a Repowise tool first (get_answer
  for how/where/why questions, search_codebase for an identifier, get_context
  for callers or a file).

## The design

- The look is the **Library** design system (a Claude design-system artifact).
  `design/tokens.json` is its token file; `npm run tokens` writes
  `src/styles/tokens.css` from it. `src/styles/components.css` is its
  component stylesheet. Change a token or a component there first, then here,
  so the two stay one.
- Never put a raw colour in a component: use a token. Pink (`accent`) is a
  fill only; pink text is `ink-accent`. Every text pair is 4.5:1 or more in
  both themes.
- Interface copy: sentence case, verbs that say what lands in the vault (Want
  to read, Not for me, Finished), dates as `Dec 4`, ratings as `8½`, and
  Claude named as the one who files notes.

## The vault contract

- The vault is a separate, private repository that belongs to the reader. Its
  CLAUDE.md and skills are Claude's instructions there, not this app's. Never
  run vault operations or process inbox notes from here.
- The note format and file names (`inbox/YYYY-MM-DDTHHMMSS-action-slug.md`)
  are defined twice: in `src/lib/notes.ts` and in the vault's
  `screening-room-inbox` skill. Change both together: the app here, and the
  vault as a pull request for the reader to review.
- Slugs follow the vault's `tools/feed.sh`; `src/lib/slug.ts` mirrors it.
  Feed headings may end in a marker such as ` *(contrarian)*`, which
  `parseFeed` keeps out of the author, as `feed.sh` does.
- The app reads only `wiki/currently-reading/`, `wiki/to-be-read/`,
  `wiki/shelved/`, `feed/latest.md`, `dismissed.csv` and `inbox/`. It never
  fetches `raw/`.
- A book is on hand when its page says `on_hand: true`. Only to-be-read and
  currently-reading pages carry it; the vault drops it when a book is shelved.
  `genre` is free text on the same pages. The vault had a library page
  (`wiki/library/library.md`) until 2026-12-19; nothing reads it now.
- It writes only new files in `inbox/`. The device check also writes
  `.library-app-check` and removes it straight away.
- `rate` notes set or change the rating of a book already in `shelved/`
  (the Rate older reads run, Change rating on a book page). Books marked
  "Don't remember it" are kept out of the run in this phone's preferences.
- `dismissed.csv` keeps only slugs. The Passed shelf names older passes by
  asking Open Library once per slug (`nameForSlug`) and keeping the answer on
  the phone.

## Rules that don't bend

- The GitHub token stays on the phone (this app's IndexedDB) and goes only to
  `api.github.com`. Never commit, log or ask for it.
- No vault data in this repository or on the site. Tests use
  `tests/sample-vault`, written by hand; never copy pages from the real vault.
- Open Library: at most one request a second, because browsers can't identify
  themselves. Its data is CC0; credit it where details are shown.
- The app shares the `bloopbop.github.io` address with the household media
  tracker and the Screening Room app, so the browser treats them as one site.
  Keep storage names unique to this app (the `library-app` IndexedDB
  database), never clear site-wide storage, and keep the service worker scoped
  to this app's path.
- Keep personal names, email addresses and phone numbers out of code, tests and
  commits.

## Commands

```bash
npm install
npm run dev                                  # development server
npm run check                                # svelte-check and TypeScript
npm test                                     # unit tests (vitest), on the sample vault
npm run coverage                             # the same, writing coverage/lcov.info (CI sends it to Repowise)
npm run tokens                               # design/tokens.json -> src/styles/tokens.css
BASE_PATH=/library/ npm run build            # production build in dist/
python3 tests/e2e/companion.py /tmp/shots    # browser test: see tests/e2e/README.md
```

## Where things are

- `src/lib/github.ts`: the REST client (tree, blobs, create and delete files).
- `src/lib/sync.ts`: syncing, the outbox of unsent notes, and taking notes back.
- `src/lib/store.ts`: IndexedDB (settings, preferences, cached files, outbox,
  cover and title lookups).
- `src/lib/vault.ts`: builds the vault from its files and finds a book across
  shelves, the feed and the dismissed list.
- `src/lib/parse.ts`, `frontmatter.ts`: book pages, the feed and
  `dismissed.csv`. `src/lib/notes.ts`: the note format.
- `src/lib/openlibrary.ts`, `scanner.ts`, `isbn.ts`: lookups and barcodes.
- `src/lib/tones.ts`: spine tones and sizes from `spine_color`, pages and slug.
- `src/lib/check.ts`: the device check. `src/lib/state.svelte.ts`: app state.
  `src/lib/views.ts`: what the screens derive from the vault.
- `src/components/`: BookCover, Spine, Shelf, RatingControl, WaitingChips,
  ActionSheet, NavBar, Icon.
- `src/views/`: Home (the Library screen), Shelves, BookPage, RateRun (Rate
  older reads), Scout, Scan and Settings.
- `tests/sample-vault/` and `src/lib/testing/fake-github.ts`: the made-up vault
  and a fake GitHub API over it, for the unit tests.
