# CLAUDE.md — Library

A phone and iPad app for the reader's Obsidian reading vault, **obsidian_books**, kept
on GitHub as the private `book_brain` repository and looked after by Claude.
The app reads the vault from GitHub with a fine-grained token kept on the
device. It shows the shelves (desk, to read, read with 1–10 ratings, passed),
the scout's picks, a barcode scanner, and a reader for the EPUBs and PDFs
in the vault's `raw/` folder, with a narrator that reads them aloud, and a player for
audiobook files kept on the phone. Loans open in their own apps, and passages from them and
from paper books can be brought in. Each action becomes a short note in the vault's `inbox/`,
for Claude to file. The app has no recommender of its own and never edits the
wiki.

It is a Svelte 5 and TypeScript web app, built with Vite and installed from
GitHub Pages (`/library/`). It's used in Chrome on an Android phone (a Galaxy
S24, 360 × 780 CSS pixels) and in Safari on an iPad (an A16, 820 × 1180). The two
share only the vault: each has its own token, places, passages and book copies.
Where this file says "phone", it means either.

## How we work

- The owner tests on the phone and merges. Work on a branch and open one pull
  request per change; never push to `main`. Merging redeploys the site, and
  the installed app updates itself.
- Before opening a pull request, run `npm run check`, `npm test` and the
  browser tests (`tests/e2e/README.md`). Say in the pull request what ran and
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
  `wiki/shelved/`, `feed/latest.md`, `dismissed.csv` and `inbox/`, and lists the
  EPUBs and PDFs in `raw/`. It fetches one only when the reader opens that book, then
  keeps a copy on the phone. It fetches nothing else in `raw/`.
- A saved passage is an ordinary `note`: the words as a quotation, the thought
  below, and the chapter and percentage in `progress`. The highlight and the place
  in the book stay on the phone. One from an audiobook is the same: the words the phone wrote
  down, a line saying so (`HEARD` in `clips.ts`), the thought, and the chapter and time in
  `progress`. Its sound stays on the phone. Highlights from Libby go as one `note`.
- `genre` is free text on to-be-read and currently-reading pages. The app
  shows nothing about books on hand: it leaves `on_hand` alone. The vault had a
  library page (`wiki/library/library.md`) until 2026-12-19; nothing reads it
  now.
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
- Nothing in a book may run or reach the network: its pages share the address
  where the token is kept. Three layers see to that: the frame can't run scripts
  (the `noScriptsInBooks` plugin in `vite.config.ts`), the app's content security
  policy, and the page policy in `src/lib/epub.ts`. `tests/e2e/reader.py` and
  `ipad.py` open a hostile page to check. foliate-js is pinned to an exact version
  for this. In Safari the lock also keeps the app from hearing taps in the page: never
  loosen it for that. `src/components/PageTouch.svelte` hears them from above.
- A PDF is read by Mozilla's pdf.js, pinned to an exact version, and only in the worker
  `src/pdf/pdf-worker.ts`: no storage, and no network but this site. Plain words, boxes
  and finished pictures come out of it, and `src/pdf/book.ts` writes the pages from
  those. Never show a page, a link or a font that comes from the PDF itself.
  `tests/e2e/pdf.py` checks this.
- The narrator's code is other people's. It runs only in the worker
  `src/narrator/worker.ts`, with no storage, under a policy from `src/sw.js` that
  lets it connect to this site alone. The page downloads the voice's files, from
  Hugging Face, and refuses any but the exact ones in `src/narrator/voices.ts`.
  `tests/e2e/listening.py` checks this.
- An audiobook's files are read only in `src/audiobook/look-worker.ts`, and the speech model
  runs only in `hear-worker.ts`: no storage, and no network but this site. The page downloads
  the model and refuses any files but the exact ones in `src/audiobook/speech.ts`. A clip's
  sound never leaves the phone. `tests/e2e/audiobook.py` checks this.
- A photo of a page is read only in `src/photo/read-worker.ts`: no storage, and no network but this
  site. The page downloads the model and refuses any files but the exact ones in
  `src/photo/model.ts`. A photo never leaves the phone and isn't kept. `tests/e2e/loans.py`
  checks this.
- What another app shares, or the reader pastes, is only shown and put in a form. Never send it by
  itself: any site can send the app a form.
- Which libraries the reader uses stays on the phone. Never name them here; tests use "anytown".
- The narrator plays as one sound that never ends (`src/narrator/stream.ts`): Android
  stops a page with the screen off when its sound ends. Never play line by line. An
  audiobook's files are joined into one for the same reason.
- Narrators are made only from voices given to the public domain or whose owner
  agreed, and the recording stays out of this repository.
- No vault data in this repository or on the site, books included. Tests use
  `tests/sample-vault`, written by hand; never copy pages from the real vault.
- Open Library: at most one request a second, because browsers can't identify
  themselves. Its data is CC0; credit it where details are shown.
- The app shares the `bloopbop.github.io` address with the household media
  tracker (`Bloopbop/household-media-tracker-recommender`), so the browser
  treats both as one site. Keep storage names unique to this app (the
  `library-app` IndexedDB database), never clear site-wide storage, and keep
  the service worker scoped to this app's path.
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
python3 tests/e2e/companion.py /tmp/shots    # browser tests: see tests/e2e/README.md
python3 tests/e2e/reader.py /tmp/shots       # the reader's; they can all run at once
python3 tests/e2e/pdf.py /tmp/shots          # PDFs
python3 tests/e2e/listening.py /tmp/shots    # the narrator's
python3 tests/e2e/audiobook.py /tmp/shots    # audiobooks, in Chrome and in Safari's engine
python3 tests/e2e/loans.py /tmp/shots        # loans, photos and sharing, in both too
python3 tests/e2e/ipad.py /tmp/shots         # reading and listening in Safari's engine
```

## Where things are

- `src/lib/github.ts`: the REST client (tree, blobs, create and delete files).
- `src/lib/sync.ts`: syncing, the outbox of unsent notes, and taking notes back.
- `src/lib/store.ts`: IndexedDB (settings, preferences, cached files, outbox,
  cover and title lookups, copies of books, places and passages, audiobooks and their sound).
- `src/lib/vault.ts`: builds the vault from its files and finds a book across
  shelves, the feed and the dismissed list.
- `src/lib/parse.ts`, `frontmatter.ts`: book pages, the feed and
  `dismissed.csv`. `src/lib/notes.ts`: the note format.
- `src/lib/book-files.ts`: which file in `raw/` is which book. `epub.ts`: opens one
  safely with foliate-js. `passages.ts`: a passage as a note and as text for
  Claude. `book-styles.ts`: how pages look.
- `src/lib/openlibrary.ts`, `scanner.ts`, `isbn.ts`: lookups and barcodes.
- `src/lib/borrow.ts`: links to libraries and apps. `libby.ts`: what Libby exports. `arrivals.ts`:
  what's pasted, chosen or shared from another app.
- `src/lib/device.ts`: "phone", "iPad" or "Mac", for the app's wording only.
  `words.ts`: the word under a finger, for PageTouch.
- `src/lib/tones.ts`: spine tones and sizes from `spine_color`, pages and slug.
- `src/lib/check.ts`: the device check. `src/lib/state.svelte.ts`: app state.
  `src/lib/views.ts`: what the screens derive from the vault.
- `src/components/`: BookCover, Spine, Shelf, RatingControl, WaitingChips,
  ActionSheet, NavBar, Icon, NarratorChoice, and the reader's PassageSheet,
  ContentsSheet, ListenSheet, FilePicker and PageTouch. For audiobooks: AudiobookFiles (on
  the book page), NowPlaying, ChaptersSheet, SpeedSheet and ClipSheet.
  For loans: Elsewhere (the links), AddPassage, PickWords and FromLibby, and BorrowCard in Settings.
- `src/views/`: Home (the Library screen), Shelves, BookPage, RateRun (Rate
  older reads), Reader (loaded only when a book is opened), Player (an audiobook), Shared
  (what another app shared), Scout, Scan and Settings.
- `src/pdf/`: PDFs. `words.ts`: from letters on paper to paragraphs, headings, notes and
  chapters (raise `LOOKED` when that changes). `pdf-worker.ts`: runs pdf.js. `book.ts`: a
  PDF as a book for foliate-js, as words or as printed pages.
- `src/narrator/`: reading aloud (`docs/narrator.md`). `voices.ts`: who can read, and
  the model's files. `script.ts`, `text.ts` and `numbers.ts`: a book as lines to say.
  `worker.ts`: makes the speech. `stream.ts`: one endless sound, as `webm.ts` (Opus, in
  Chrome) or `mp4.ts` (AAC, in Safari). `allow.ts`: what Safari needs.
  `listening.svelte.ts`: all of it together. `last.ts`: how the last time went.
  `public/narrators/`: the voices; `scripts/add-narrator.py` makes one.
- `src/audiobook/`: audiobooks (`docs/audiobooks.md`). `look.ts`: what's in the files, read by
  `mp3.ts` and `mp4.ts`. `sound.ts`: joining and cutting without changing the sound.
  `adding.svelte.ts`: keeps one, in the first form this browser plays. `player.svelte.ts`: the
  one player. `clips.ts`: the last 30 seconds, and its note. `hearing.ts`, `hear.ts` and
  `speech.ts`: writing down what was said, and the model's files.
- `src/photo/`: photos of pages (`docs/loans.md`). `lines.ts`: finds the lines and cuts them out.
  `words.ts`: letters, paragraphs. `reading.ts`: both together, whichever way up.
  `model.ts`: the model's files.
- `src/lib/downloads.ts`: files fetched once and checked, for the narrator and the models.
  `one-job.ts`: a worker started for one piece of work. `onnx.ts` and `memory.ts`: ONNX Runtime, which runs them. `one-sound.ts`: only one
  thing plays at a time. `boxes.ts`: writing MP4 files.
- `src/sw.js`: the service worker. Keeps the app offline, adds the headers that
  the narrator and the other workers need, and takes in what Android shares.
- `tests/sample-vault/` and `src/lib/testing/fake-github.ts`: the made-up vault
  and a fake GitHub API over it, for the unit tests.
