# Requirements: reading, listening and talking

Draft, 2026-12-28. Nothing here is built. It says what Library should become:
the place the reader reads, listens, saves passages and talks about them with
Claude, using books they already have or can borrow.

## Settled

- **EPUBs come first.** The app can open an unlocked EPUB fully: show it,
  narrate it, save from it and talk about it. Loans and streams play in their
  own apps, and Library collects what the reader saves from them.
- **No syncing between formats.** Nothing matches an EPUB to a loan or an
  audiobook. Each format has its own bookmark. When Library narrates an EPUB
  it already knows the words being spoken, so nothing needs matching.
- **Narration is free.** No paid voices.
- **Open source first.** Use or learn from existing projects before writing
  our own.

## What each source allows

| Source | Read or listen | Save a passage | Talk with Claude |
|---|---|---|---|
| Unlocked EPUBs | In Library | Exact words, by touch or voice | Yes |
| Audiobook files the reader owns | In Library | The last 30 seconds, as sound and text | About the clip |
| Libby | Opens Libby | Its export of highlights and notes (audiobooks to be confirmed) | About what was saved |
| cloudLibrary, hoopla | Opens their app | Screenshot or spoken note | About what was saved |
| Spotify, YouTube | Opens their app | The time and a spoken note | About the note only: Spotify's policy bars giving its content to an AI model |
| Paper books | On paper | A photo of the page | About what was saved |

## Requirements

### Read and listen

- **R1.** Add EPUBs and audio files from the phone. The files stay on the phone.
- **R2.** Start any EPUB as audio at any time, offline and with the screen off.
- **R3.** Each book page shows every way to get that book and opens the right app.
- **R4.** Each format keeps its own bookmark. A bookmark can be sent on its own,
  without a note. (Today "Where you are" needs words with it.)

### Narration

- **R5.** Choose the narrator, speed and style for each book.
- **R6.** Full cast: each character has their own voice, the same one throughout
  the book, and a narrator reads the rest.
- **R7.** The reader can see the cast, correct who is speaking and change a voice.

### Passages

- **R8.** Save a passage by highlighting, by saying "save that", by photo, or by
  sharing text from another app.
- **R9.** Add a thought by voice or typing. The passage, its place and the thought
  go to the vault's `inbox/` as one note for Claude to file.

### Conversation

- **R10.** Stop anywhere and talk with Claude about the passage. Claude is given
  the book only up to that point, so it can't spoil the rest.
- **R11.** Claude can answer aloud and quote lines in the characters' voices, then
  hand back to the book.
- **R12.** The reader chooses which parts of a conversation to keep.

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
| **kenkui** 10.2.1 (first choice on a computer) | Apache-2.0 | EPUB to a chaptered audiobook on an ordinary processor. 95 voices, not cleared for commercial use. The cast can be corrected before it renders. Working out who speaks needs a language model, which can be a free local one. |
| castbook | Not confirmed | Similar, also works without a graphics card, and can export text labelled by speaker. |
| projectstoryvoice | AGPL-3.0 | Full-cast narration of EPUBs inside a browser. The closest match to R6, but on phones it falls back to the phone's own voices because Kokoro may be too heavy. |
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

1. Claude reads the book in a vault session and writes a cast file: the
   characters, a voice for each, and who speaks each line. It holds positions
   in the book, not the book's text.
2. The app reads the cast file and narrates on the phone with those voices.
3. If the phone is too slow, it prepares chapters ahead while charging, or the
   book is rendered on a computer and added as an audio file (R1).

Step 1 needs the EPUB where Claude can read it, and a new folder in the vault.

## Two ways to talk with Claude

- **Through the Claude app, at no extra cost.** Library shares the passage and
  its context to the Claude app, which has voice mode on every plan. The reader
  leaves Library to talk. Sharing into the app needs testing on the phone.
- **Inside Library, paid by use.** The app calls Claude directly with an API
  key, billed separately from a Claude subscription. Needed for R11 and for
  talking while the book plays.

## Project rules this would change

- The app would contact new hosts to download voices, so the content security
  policy in `vite.config.ts` needs them, and needs to let book pages load from
  `blob:` addresses. Scripts inside books must stay blocked: the GitHub token is
  kept at the same address.
- A Claude API key, if used, follows the GitHub token's rules: kept on the
  phone, sent only to its own service, never logged or committed.
- Books, generated audio and saved passages never go into this repository or
  onto the site.
- Passages and bookmarks need fields in the note format, which is defined here
  and in the vault. Both change together.

## Order of work

1. **Voice test on the phone:** the same page read by Supertonic, Kokoro and the
   phone's own voices, timing each and checking playback with the screen off.
2. **Reader and passages:** open an EPUB, highlight, save to the vault.
3. **Talk through the Claude app** about a saved passage.
4. **Narration:** one voice, then the full cast.
5. **Loans:** links, Libby import, photos and sharing.
6. **Conversation inside Library**, if the owner accepts the cost.

## Still to decide

- Whether conversation may cost money, or stays in the Claude app.
- Where EPUBs live: on the phone only, or also where Claude can read them to
  write the cast file.
- Whether a computer is available for rendering full-cast books.

## Sources

- Readers: [foliate-js](https://github.com/johnfactotum/foliate-js),
  [Readium navigator](https://www.npmjs.com/package/@readium/navigator),
  [epub.js](https://www.npmjs.com/package/epubjs),
  [Readest](https://readest.com/docs/reading)
- Voices: [Supertonic](https://pypi.org/project/supertonic/),
  [kokoro-js](https://www.npmjs.com/package/kokoro-js),
  [HeadTTS, for Kokoro's model sizes](https://www.npmjs.com/package/@met4citizen/headtts)
- Full cast: [kenkui](https://pypi.org/project/kenkui/),
  [castbook](https://github.com/preferedev/castbook),
  [projectstoryvoice](https://github.com/DharmikKhuman/projectstoryvoice),
  [ModernBookNLP paper](https://arxiv.org/pdf/2608.02359)
- Services: [Libby's export](https://help.libbyapp.com/6151.htm),
  [Spotify's developer policy](https://developer.spotify.com/policy),
  [Chrome's on-device speech recognition](https://groups.google.com/a/chromium.org/g/blink-dev/c/P8P-x7AnC6I),
  [sharing into a web app](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target),
  [Claude's voice mode](https://support.claude.com/en/articles/11101966-using-voice-mode-on-claude-mobile-apps)
