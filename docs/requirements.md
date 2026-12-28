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
- **One narrator reads the whole book.** A full cast was tried on a Mac on
  2026-12-28 and dropped: the voices were at different volumes, and the
  handovers between narrator and characters were awkward.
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

- **R5.** Choose the narrator and speed for each book. The narrator reads whole
  paragraphs, at an even volume, so the reading flows.

R6 and R7, the full cast, were dropped.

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
| Readest | AGPL-3.0 | A finished, free Android reader built on foliate-js. Reads aloud with the screen off and exports highlights as Markdown or JSON. Good to use now and to learn from. |

### Voices on the phone

| Project | Licence | Why, and why not |
|---|---|---|
| **Pocket TTS** 4.0.1 (test first) | Code MIT, voices vary | Its narrator was the one the owner preferred in the trial. Has smaller English models, and others have made versions that run in a browser. No phone figures found. |
| **Supertonic 3** | Code MIT, voices OpenRAIL-M | About 40 to 80 times faster than speech on a laptop chip, by its maker's figures; no phone figures found. 10 voices, about a 400 MB download. |
| **Kokoro** (kokoro-js 1.2.1) | Apache-2.0 | 28 English voices. Model from about 86 MB. Slower: only rough estimates for phones like the S24. |
| The phone's own voices | Built in | No download, but plainer. Playing with the screen off is unconfirmed. |

### Saving passages

| Project | Licence | Why, and why not |
|---|---|---|
| tesseract.js 7.0.0 | Apache-2.0 | Reads the text in a photo of a page, on the phone. |
| Chrome's speech recognition | Built in | Turns speech into text, but on Android the speech goes to a server: in May 2026 Chrome's team said on-device recognition wasn't supported there. |

The app's own code has no licence yet. Copying code from an AGPL project would
bring that licence with it, so learn from those projects and copy nothing
unless the owner chooses the AGPL for Library.

## How narration works

The phone makes the sound as the reader listens, so any EPUB can start at once
(R2). If no voice is good or fast enough on the phone, a Mac makes the whole book
beforehand with one narrator, and the finished file is copied to the phone and
added there (R1). A long book is hundreds of megabytes, and GitHub refuses files
over 100 MB, so audiobooks don't go in the vault.

## Project rules this would change

- The app would contact new hosts to download voices, so the content security
  policy in `vite.config.ts` needs them, and needs to let book pages load from
  `blob:` addresses. Scripts inside books must stay blocked: the GitHub token is
  kept at the same address.
- If EPUBs live in the vault's `raw/`, the rule that the app never fetches `raw/`
  becomes: it fetches one EPUB from there when the reader opens that book.
- Books, generated audio and saved passages never go into this repository or
  onto the site.
- Passages can start as ordinary notes: the words as a quotation, the thought
  below, and the place in the note's `progress`. A bookmark sent without words is
  new to the note format, which is defined here and in the vault, so both change
  together.

## Order of work

1. **Reader and passages:** open an EPUB, highlight, save to the vault, Copy for
   Claude.
2. **Listening at once:** test Pocket TTS, Supertonic, Kokoro and the phone's own
   voices on the phone, including with the screen off, then build on the best.
3. **Playing audiobook files**, and saving the last 30 seconds.
4. **Loans:** links, Libby import, photos and sharing.

## Still to decide

- Whether the app may read EPUBs from the vault's `raw/`. It is suggested because
  the vault is private, Claude already works in it, and the app already has
  access to it.

## Sources

- Readers: [foliate-js](https://github.com/johnfactotum/foliate-js),
  [Readium navigator](https://www.npmjs.com/package/@readium/navigator),
  [epub.js](https://www.npmjs.com/package/epubjs),
  [Readest](https://readest.com/docs/reading)
- Voices: [Pocket TTS](https://pypi.org/project/pocket-tts/),
  [Supertonic](https://pypi.org/project/supertonic/),
  [kokoro-js](https://www.npmjs.com/package/kokoro-js),
  [HeadTTS, for Kokoro's model sizes](https://www.npmjs.com/package/@met4citizen/headtts)
- Services: [Libby's export](https://help.libbyapp.com/6151.htm),
  [Spotify's developer policy](https://developer.spotify.com/policy),
  [Chrome's on-device speech recognition](https://groups.google.com/a/chromium.org/g/blink-dev/c/P8P-x7AnC6I),
  [sharing into a web app](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target)
