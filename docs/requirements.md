# Requirements: reading and listening

Draft, 2026-12-28. It says what Library should become: the place the reader reads,
listens and saves passages, using books they already have or can borrow. The
reader, the narrator, the audiobook player and loans are built; each requirement below says what is.

## Settled

- **EPUBs come first.** The app can open an unlocked EPUB fully: show it,
  narrate it and save from it. Loans and streams play in their own apps, and
  Library collects what the reader saves from them.
- **No syncing between formats.** Nothing matches an EPUB to a loan or an
  audiobook. Each format has its own bookmark. When Library narrates an EPUB
  it already knows the words being spoken, so nothing needs matching.
- **Library is where the reader reads, on the iPad as well as the phone.** Decided on
  2026-12-28, in place of Apple Books. EPUBs and PDFs from Apple Books go in `raw/`.
  Books bought from Apple's store are locked, so they stay in Apple Books.
- **Everything is free.** No paid voices and no paid calls to Claude. A feature
  that can't be free isn't built.
- **EPUBs live in the vault's `raw/` folder**, where Claude can read them. Library
  fetches one when the reader opens that book.
- **One narrator reads the whole book.** A full cast was tried on a Mac on
  2026-12-28 and dropped: the voices were at different volumes, and the
  handovers between narrator and characters were awkward. Peter Yearsley, read by
  Pocket TTS, was chosen on the phone on 2026-12-28.
- **Conversation inside the app comes later**, and only if it can be free. Until
  then the reader pastes a passage into Claude, or asks Claude with the context.
- **Open source first.** Use or learn from existing projects before writing
  our own.

## What each source allows

| Source | Read or listen | Save a passage | Ask Claude about it |
|---|---|---|---|
| Unlocked EPUBs | In Library | Exact words, by touch or voice | Yes |
| PDFs | In Library | Exact words, where the PDF has any | Yes |
| Audiobook files the reader owns | In Library | The last 30 seconds, as sound and text | About the clip |
| Libby | Opens Libby | Its export of highlights and notes (from an audiobook, only the places and notes) | About what was saved |
| cloudLibrary, hoopla | Opens their app or site | A photo or screenshot of the page, or typed | About what was saved |
| Spotify, YouTube | Opens their app | The time and a typed note | About the note only: Spotify's policy bars giving its content to an AI model |
| Paper books | On paper | A photo of the page | About what was saved |

## Requirements

### Read and listen

- **R1.** Open an EPUB from the place Claude reads it, and keep a copy on the phone
  for offline use. Add audiobook files from the phone; those stay on the phone.
  *EPUBs: built in 0.4.0. PDFs: built in 0.7.0. Audiobook files: built in 0.8.0.*
- **R2.** Start any EPUB as audio at any time, offline and with the screen off.
  *Built in 0.5.0, and confirmed with the screen off on the phone.*
- **R3.** Each book page shows every way to get that book and opens the right app.
  *Links: built in 0.9.0. Whether they open the apps is to be tried.*
- **R4.** Each format keeps its own bookmark. A bookmark can be sent on its own,
  without a note. (Today "Where you are" needs words with it.) *Each has its own: built
  in 0.8.0. Sending one alone isn't.*

### Narration

- **R5.** Choose the narrator and speed for each book. The narrator reads whole
  paragraphs, at an even volume, so the reading flows. *Built in 0.5.0.*

R6 and R7, the full cast, were dropped.

### Passages

- **R8.** Save a passage by highlighting, by saying "save that", by photo, or by
  sharing text from another app. *Highlighting: built in 0.4.0. The last 30 seconds of an
  audiobook: built in 0.8.0. By photo, by pasting, from Libby, and shared by another app on
  Android: built in 0.9.0. By saying "save that": not built.*
- **R9.** Add a thought by voice or typing. The passage, its place and the thought
  go to the vault's `inbox/` as one note for Claude to file. *Typing: built in
  0.4.0.*

### Asking Claude

- **R10.** "Copy for Claude" on any passage: one tap copies the words, the book and
  the chapter, with a request not to give away anything beyond that point. *Built in
  0.4.0.*

### Later, only if free

- **R11.** Stop anywhere and talk with Claude inside Library about the passage.
- **R12.** Claude answers aloud, then hands back to the book. The reader chooses
  which parts to keep.

## Open-source candidates

Versions, dates and licences of packages were read from npm and PyPI on
2026-12-28. Notes on GitHub projects come from search summaries of their pages.
The voice test ran on the
phone in 0.4.1, and Peter Yearsley (Pocket TTS) was chosen.

### Showing EPUBs

| Project | Licence | Why, and why not |
|---|---|---|
| **foliate-js** 1.0.1 (in use) | MIT | Small, with no required dependencies. Has highlighting, exact positions, search and text split for narration. Its README calls it unstable, so it is pinned to this version. |
| Readium navigator 2.19.1 | BSD-3-Clause | Updated this month and built by an established project. Not yet compared in detail. |
| epub.js 0.3.93 | BSD-2-Clause | Widely used, but its last release was in 2022. |
| Readest | AGPL-3.0 | A finished, free Android reader built on foliate-js. Reads aloud with the screen off and exports highlights as Markdown or JSON. Good to use now and to learn from. |

### Showing PDFs

| Project | Licence | Why, and why not |
|---|---|---|
| **pdf.js** 6.5.438 (in use) | Apache-2.0 | Mozilla's, and the one in Firefox, so its safety is looked after. It gives letters and their places; the app works out lines, paragraphs and chapters from those. Pinned, and shut in a worker of its own. |

### Voices on the phone

| Project | Licence | Why, and why not |
|---|---|---|
| **Pocket TTS** (in use) | Code MIT, voices vary | Its narrator was the one the owner preferred in the trial. Runs in the browser through `pocket-tts-fast`: `narrator.md`. |
| **Supertonic 3** | Code MIT, voices OpenRAIL-M | About 40 to 80 times faster than speech on a laptop chip, by its maker's figures; no phone figures found. 10 voices, about a 400 MB download. |
| **Kokoro** (kokoro-js 1.2.1) | Apache-2.0 | 28 English voices. Model from about 86 MB. Slower: only rough estimates for phones like the S24. |
| The phone's own voices | Built in | No download, but plainer. Playing with the screen off is unconfirmed. |

### Playing audiobook files

| Project | Licence | Why, and why not |
|---|---|---|
| **music-metadata** 13.10.0 (in use) | MIT | Reads the titles, numbers and chapters in MP3 and M4B files. Pinned, and shut in a worker of its own. Joining and cutting the sound is the app's own code: `audiobooks.md`. |
| **Parakeet TDT-CTC 110M** (in use) | CC BY 4.0 | Writes down the last 30 seconds on the phone, with punctuation and capitals. The figures are in `audiobooks.md`. English only. |

### Saving passages

| Project | Licence | Why, and why not |
|---|---|---|
| **PP-OCRv6 small** (in use) | Apache-2.0 | Reads the text in a photo of a page, on the phone, with the runtime the narrator already uses. The figures are in `loans.md`. |
| tesseract.js 7.0.0 | Apache-2.0 | Does the same. Not tried: it would bring a second runtime. |
| Chrome's speech recognition | Built in | Turns speech into text, but on Android the speech goes to a server: in May 2026 Chrome's team said on-device recognition wasn't supported there. |

The app's own code has no licence yet. Copying code from an AGPL project would
bring that licence with it, so learn from those projects and copy nothing
unless the owner chooses the AGPL for Library.

## How narration works

The phone makes the sound as the reader listens, so any EPUB can start at once
(R2). If no voice is good or fast enough on the phone, a Mac makes the whole book
beforehand with one narrator, and the finished file is copied to the phone and
added there, like any audiobook (R1).

## Project rules this would change

- Books, generated audio and saved passages never go into this repository or
  onto the site.
- A bookmark sent without words is new to the note format, which is defined here
  and in the vault, so both change together. Passages are ordinary notes and
  changed nothing.

## Order of work

1. **Reader and passages:** open an EPUB, highlight, save to the vault, Copy for
   Claude. *Built in 0.4.0.*
2. **Listening at once:** the narrator reads an open book. *Built in 0.5.0:
   `narrator.md`.*
3. **The iPad:** both of these in Safari. *Built in 0.6.0, and to be tried on the iPad.*
4. **PDFs** in `raw/`: read them, and hear those that hold real words. When a book
   comes as both, the EPUB is better: its text fits the screen and reads aloud
   without guessing where paragraphs end. *Built in 0.7.0.*
5. **Playing audiobook files**, and saving the last 30 seconds. *Built in 0.8.0:
   `audiobooks.md`.*
6. **Loans:** links, Libby import, photos and sharing. *Built in 0.9.0: `loans.md`.*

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
