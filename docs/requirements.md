# Requirements: reading and listening

Draft, 2026-12-28. Nothing here is built. It says what Library should become:
the place the reader reads, listens and saves passages, using books they already
have or can borrow.

## Settled

- **EPUBs come first.** The app can open an unlocked EPUB fully: show it,
  narrate it and save from it. Loans and streams play in their own apps, and
  Library collects what the reader saves from them.
- **No syncing between formats.** Nothing matches an EPUB to a loan or an
  audiobook. Each format has its own bookmark. When Library narrates an EPUB
  it already knows the words being spoken, so nothing needs matching.
- **Everything is free.** No paid voices and no paid calls to Claude. A feature
  that can't be free isn't built.
- **EPUBs live where Claude can read them.**
- **Full-cast books are made on a Mac** with Apple silicon, then played on the
  phone.
- **Conversation inside the app comes later**, and only if it can be free. Until
  then the reader pastes a passage into Claude, or asks Claude with the context.
- **Open source first.** Use or learn from existing projects before writing
  our own.

## What each source allows

| Source | Read or listen | Save a passage | Ask Claude about it |
|---|---|---|---|
| Unlocked EPUBs | In Library | Exact words, by touch or voice | Yes |
| Audiobook files the reader owns | In Library | The last 30 seconds, as sound and text | About the clip |
| Libby | Opens Libby | Its export of highlights and notes (audiobooks to be confirmed) | About what was saved |
| cloudLibrary, hoopla | Opens their app | Screenshot or spoken note | About what was saved |
| Spotify, YouTube | Opens their app | The time and a spoken note | About the note only: Spotify's policy bars giving its content to an AI model |
| Paper books | On paper | A photo of the page | About what was saved |

## Requirements

### Read and listen

- **R1.** Open an EPUB from the place Claude reads it, and keep a copy on the phone
  for offline use. Add audiobook files from the phone; those stay on the phone.
- **R2.** Start any EPUB as audio at any time, offline and with the screen off.
- **R3.** Each book page shows every way to get that book and opens the right app.
- **R4.** Each format keeps its own bookmark. A bookmark can be sent on its own,
  without a note. (Today "Where you are" needs words with it.)

### Narration

- **R5.** Choose the narrator, speed and style for each book.
- **R6.** Full cast, for books prepared on a Mac: each character has their own voice
  throughout the book, and a narrator reads the rest.
- **R7.** The cast can be checked, and speakers and voices corrected, before the
  whole book is made.

### Passages

- **R8.** Save a passage by highlighting, by saying "save that", by photo, or by
  sharing text from another app.
- **R9.** Add a thought by voice or typing. The passage, its place and the thought
  go to the vault's `inbox/` as one note for Claude to file.

### Asking Claude

- **R10.** "Copy for Claude" on any passage: one tap copies the words, the book and
  the chapter, with a request not to give away anything beyond that point.

### Later, only if free

- **R11.** Stop anywhere and talk with Claude inside Library about the passage.
- **R12.** Claude answers aloud, then hands back to the book. The reader chooses
  which parts to keep.

## Open-source candidates

Versions, dates and licences of packages were read from npm and PyPI on
2026-12-28. Notes on GitHub projects come from search summaries of their pages.
None has been run on the phone.

### Showing EPUBs

| Project | Licence | Why, and why not |
|---|---|---|
| **foliate-js** 1.0.1 (first choice) | MIT | Small, with no required dependencies. Has highlighting, exact positions, search and text split for narration. Its README calls it unstable, so pin a version. |
| Readium navigator 2.19.1 | BSD-3-Clause | Updated this month and built by an established project. Not yet compared in detail. |
| epub.js 0.3.93 | BSD-2-Clause | Widely used, but its last release was in 2022. |
| Readest | AGPL-3.0 | A finished, free Android reader built on foliate-js. Reads aloud with the screen off and exports highlights as Markdown or JSON. Good to use now and to learn from; no full cast found. |

### Voices on the phone

| Project | Licence | Why, and why not |
|---|---|---|
| **Supertonic 3** (test first) | Code MIT, voices OpenRAIL-M | About 40 to 80 times faster than speech on a laptop chip, by its maker's figures; no phone figures found. 10 voices, about a 400 MB download. |
| **Kokoro** (kokoro-js 1.2.1) | Apache-2.0 | 28 English voices, so better for a cast. Model from about 86 MB. Slower: only rough estimates for phones like the S24. |
| The phone's own voices | Built in | No download, but plainer. Playing with the screen off is unconfirmed. |

### Full cast

| Project | Licence | Why, and why not |
|---|---|---|
| **kenkui** 10.2.1 (first choice on a computer) | Apache-2.0 | EPUB to a chaptered audiobook without a graphics card. Needs a Mac with Apple silicon: it depends on PyTorch 2.5 or later, which has no Intel Mac version. 95 voices, not cleared for commercial use. The cast can be corrected before it renders. Working out who speaks needs a language model, which can be a free local one. |
| castbook | Not confirmed | Similar, also works without a graphics card, and can export text labelled by speaker. |
| projectstoryvoice | AGPL-3.0 | Full-cast narration of EPUBs inside a browser. On phones it falls back to the phone's own voices because Kokoro may be too heavy. |
| ModernBookNLP | Not confirmed | Works out who speaks each line without a large model. Its authors report 94.5% accuracy on novels. |

### Saving passages

| Project | Licence | Why, and why not |
|---|---|---|
| tesseract.js 7.0.0 | Apache-2.0 | Reads the text in a photo of a page, on the phone. |
| Chrome's speech recognition | Built in | Turns speech into text, but on Android the speech goes to a server: in May 2026 Chrome's team said on-device recognition wasn't supported there. |

The app's own code has no licence yet. Copying code from an AGPL project would
bring that licence with it, so learn from those projects and copy nothing
unless the owner chooses the AGPL for Library.

## How a free full cast could work

1. **Who is speaking.** Claude reads the EPUB in a session and marks who says each
   line, or a free language model on the Mac does it. kenkui keeps corrections in
   a file beside the EPUB. Claude writing that file directly is untested.
2. **Making it.** kenkui makes the audiobook on the Mac. The makers of its voices
   report about six times faster than speech on a MacBook Air M4, so a 13-hour
   book would take a little over two hours.
3. **Getting it to the phone.** Copied straight to the phone and added there (R1).
   A long book is hundreds of megabytes, and GitHub refuses files over 100 MB,
   so audiobooks don't go in the vault.

Listening at once to a book that hasn't been prepared uses a single voice on the
phone (R2, R5).

## Project rules this would change

- The app would contact new hosts to download voices, so the content security
  policy in `vite.config.ts` needs them, and needs to let book pages load from
  `blob:` addresses. Scripts inside books must stay blocked: the GitHub token is
  kept at the same address.
- If EPUBs live in the vault's `raw/`, the rule that the app never fetches `raw/`
  becomes: it fetches one EPUB from there when the reader opens that book.
- Books, generated audio and saved passages never go into this repository or
  onto the site.
- Passages and bookmarks need fields in the note format, which is defined here
  and in the vault. Both change together.

## Order of work

1. **Full-cast trial on the Mac:** `tools/full-cast-trial.py` reads one scene with
   a full cast and again with one narrator, using the voices kenkui uses. If it is
   worth listening to, the next trial is one chapter of the owner's own EPUB in
   kenkui.
2. **Reader and passages:** open an EPUB, highlight, save to the vault, Copy for
   Claude.
3. **Playing audiobook files**, including finished full-cast books, and saving the
   last 30 seconds.
4. **Listening at once:** test Supertonic, Kokoro and the phone's own voices on the
   phone, including with the screen off, then build on the best.
5. **Loans:** links, Libby import, photos and sharing.

## Still to decide

- Whether the full cast is worth listening to, after the trial.
- Exactly where EPUBs live. The vault's `raw/` is suggested: the vault is private,
  Claude already works in it, and the app already has access to it.

## Sources

- Readers: [foliate-js](https://github.com/johnfactotum/foliate-js),
  [Readium navigator](https://www.npmjs.com/package/@readium/navigator),
  [epub.js](https://www.npmjs.com/package/epubjs),
  [Readest](https://readest.com/docs/reading)
- Voices: [Supertonic](https://pypi.org/project/supertonic/),
  [kokoro-js](https://www.npmjs.com/package/kokoro-js),
  [HeadTTS, for Kokoro's model sizes](https://www.npmjs.com/package/@met4citizen/headtts)
- Full cast: [kenkui](https://pypi.org/project/kenkui/),
  [Pocket TTS, its voices](https://pypi.org/project/pocket-tts/),
  [castbook](https://github.com/preferedev/castbook),
  [projectstoryvoice](https://github.com/DharmikKhuman/projectstoryvoice),
  [ModernBookNLP paper](https://arxiv.org/pdf/2608.02359)
- Services: [Libby's export](https://help.libbyapp.com/6151.htm),
  [Spotify's developer policy](https://developer.spotify.com/policy),
  [Chrome's on-device speech recognition](https://groups.google.com/a/chromium.org/g/blink-dev/c/P8P-x7AnC6I),
  [sharing into a web app](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target)
