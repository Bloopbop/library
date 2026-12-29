# Library

A phone and iPad app for **obsidian_books**, an Obsidian reading vault kept on GitHub
(the `book_brain` repository) and looked after by Claude. It shows the vault as
a bookcase: the books on the desk, the to-read shelf, the read shelf as spines
with your 1–10 ratings, the scout's picks and the ones you passed on. A barcode
scanner adds books from the shop or the shelf. Books whose EPUB or PDF is in the
vault's `raw/` folder open in the app, where you can save passages or have the book read
aloud. Audiobook files you own play in the app too.

The app has no recommender of its own and never edits the wiki. Every action
(want, hold or pass on a pick; start, note, finish or stop a book; add a
scanned book, or log one read before, with a rating; rate an older read or
change a rating) is written to the vault's
`inbox/` as a short note. Claude files the notes at the start of the next
session, using the vault's `screening-room-inbox` skill, and deletes them.
Until then the app shows each note as waiting, with Undo.

Barcode scanning uses the phone's own barcode reader (Chrome on Android; on an iPad,
type the ISBN); book
details and covers come from [Open Library](https://openlibrary.org). It costs
nothing to run: GitHub Pages hosts it and GitHub holds the vault.

## Reading a book

Put an unlocked EPUB or PDF (one without a shop's or library's copy protection) in the
vault's `raw/` folder, sync, and its book page gets *Open the book*. The app
finds the file by its name: the title, with or without the author, or the book's
slug. If it can't tell, choose the file on the book page. GitHub takes files up to
100 MB. When a book is there as both, the EPUB opens: it was made to fit any screen.

Apple Books: a book you didn't buy from Apple's store can be dragged out of it on a Mac.
If what lands is a folder rather than a file, zip it into one EPUB first; the app says
so when it finds one. Books bought from the store are locked and can't be opened.

- Tap the sides of the page, or swipe, to turn it. The app keeps your place, and
  a copy of the book for reading offline.
- Select words (on an iPad, hold one, then drag either end), then *Save passage* to send them to the vault with a thought, or
  *Copy for Claude* to take them into a chat, with the book, the chapter and a
  request not to give away what comes next.
- The contents button has the chapters, your passages and the text size.

A PDF opens as words that fit the screen, without the title and number at the top and
bottom of every page, so it can be marked and heard like any other book. The contents
button also shows it as *Printed pages*: on an iPad or phone, look closer with two
fingers. Now and then a table or an odd layout comes out muddled as words, and the
printed page has it right. A PDF that is only pictures of pages, as scans often are,
opens as those pages and can't be read aloud.

Places, highlights and copies stay on the phone. Books are shown with
[foliate-js](https://github.com/johnfactotum/foliate-js) (MIT licence), and PDFs are read
with Mozilla's [pdf.js](https://github.com/mozilla/pdf.js) (Apache 2.0). The site's
[licences.txt](https://bloopbop.github.io/library/licences.txt) has the terms of both, of the fonts that come with
pdf.js, and of the other code the app is built on.

## Listening to a book

*Listen*, on the book page or in the open book, reads it aloud from your place, with
the screen off too. The first time, it downloads the narrator (125.5 MB); after that it
works offline. The line being read is underlined and the pages turn with it.

Tap the narrator's name to change the narrator or speed for that book. Settings,
Listening, has the ones for every book, and lets you hear each. `docs/narrator.md`
says how to add a narrator.

The voice is [Pocket TTS](https://github.com/kyutai-labs/pocket-tts) by Kyutai (CC BY
4.0), converted by KevinAHM, with voices from LibriVox readers (CC0). It is made on the
phone: nothing of the book is sent anywhere.

## Playing an audiobook

*Add an audiobook*, on any book's page, takes MP3, M4B or M4A files from the phone or
iPad. Choose all of a book's files together; the app puts them in order and joins them.
On an iPad, files sent from a Mac by AirDrop or iCloud Drive are in the Files app. Files
locked by a shop, such as Audible's, can't be played.

- It keeps your place, and plays on with the screen off and while you look at other pages.
  The contents button has the chapters and your passages. *Speed* also has a sleep timer.
- *Save the last 30 seconds* writes down what was just said, for you to put right, add a
  thought and send to the vault, or copy for Claude. The first time, it downloads what does
  that (136.5 MB). It works for English.
- The files, your place and the sound of your passages stay on that device. Nothing of an
  audiobook goes to the vault but the words you send.

Speech is written down by Parakeet, by NVIDIA (CC BY 4.0), converted by OpenVoiceOS. What
the files say of themselves is read with
[music-metadata](https://github.com/Borewit/music-metadata) (MIT). `docs/audiobooks.md`
says how it all works.

## Loans, paper books and other apps

*Borrow or play it*, on each book's page, looks for the book in your libraries, hoopla, Spotify
and YouTube. Add your libraries and choose the apps in Settings, *Where you borrow and play*.

*Save a passage*, on the page of a book you've started, takes words from anywhere else:

- *Take a photo* of a page, or choose one. The first time, it downloads what reads it (31.2 MB).
  Tap the first word you want, then the last. The photo never leaves the phone and isn't kept.
- *Paste*, or type them.
- *Bring in highlights from Libby* takes the file Libby exports, with all your highlights and notes in
  that book, and sends them as one note. The next time, it offers only the new ones.
- On Android, choose Library in another app's Share list. An iPad doesn't offer web apps there, so
  copy and paste.

Photos are read by PP-OCRv6, by PaddlePaddle (Apache 2.0). `docs/loans.md` says how it all works.

## Setting it up

1. **Public repository.** GitHub Pages is free only for public repositories.
   This one holds app code and nothing from the vault, so it can be public:
   Settings → General → Danger Zone → Change visibility.
2. **Hosting.** Settings → Pages → Source: *GitHub Actions*. Each push to
   `main` builds the app and deploys it to
   `https://<owner>.github.io/library/`.
3. **A token for the vault.** On GitHub: Settings → Developer settings →
   Fine-grained tokens → Generate new token. Repository access: *only* the
   vault repository. Permissions: Contents → *Read and write*. A token you
   already have with that access works too.
4. **On the phone.** Open the app's address in Chrome, then *Add to home
   screen*. Enter the vault as `owner/name`, paste the token, and give the
   vault's name in Obsidian (`obsidian_books`) for the Open in Obsidian links.
   Then Settings → *Run the check*.
5. **On an iPad.** Open the address in Safari (26 or later), then Share → *Add to Home
   Screen*. Open it from there before connecting it as above, since the installed app
   keeps its own storage. Close it and open it once more before the first *Listen*. The
   iPad and the phone share the vault, and each keeps its own place in a book.

## Privacy

- The token is kept in this app's own storage on the phone (the `library-app`
  IndexedDB database) and is only ever sent to `api.github.com`. Nothing from
  the vault is in this repository or on the public site: the app reads the
  vault at run time, with the token.
- Lookups send an ISBN, a typed title, or a passed book's slug to Open
  Library. Covers load from Open Library's cover service.
- The app reads only the files it shows (`wiki/currently-reading/`,
  `wiki/to-be-read/`, `wiki/shelved/`, `feed/latest.md`, `dismissed.csv`,
  `inbox/`) and the names of the EPUBs and PDFs in `raw/`. It fetches one only when
  you open that book, and nothing else in `raw/`.
- Nothing inside a book can run or reach the internet from the app.
- The narrator, and what writes down speech and reads photos, are downloaded from Hugging Face the first
  time they're needed. Their code runs apart from the app's data and can't connect to any
  other site. An audiobook's sound and a photo of a page never leave the phone.
- Links to libraries and other apps carry the book's title and author, and are followed only when you
  tap them. Which libraries you use is kept on the phone.
- Several GitHub Pages projects under one account share one web address, so
  the browser treats them as one site. *Forget this vault* in Settings deletes
  only this app's data.

## The design

The look comes from the **Library** design system: the Omchi palette (blush,
forest, pink, sage, green, olive, mauve, plum), Instrument Serif and
Instrument Sans (both under the SIL Open Font License, served from the app's
own files), acrylic shelf ledges, spines for read books and typographic covers
for books without art. `design/tokens.json` is the design system's token file;
`npm run tokens` turns it into `src/styles/tokens.css`, and
`src/styles/components.css` holds its component styles.

## The notes

One file per action, named so they sort by time, for example
`inbox/2026-11-24T193000-finish-bleak-house-charles-dickens.md`:

```markdown
---
type: app-note
action: finish
title: "Bleak House"
author: "Charles Dickens"
slug: bleak-house-charles-dickens
rating: 8.5
sent: 2026-11-24T19:30:00-05:00
---
Esther's chapters carried it.
```

`action` is one of `watch`, `pass`, `hold`, `start`, `note`, `finish`,
`abandon`, `add`, `read` or `rate`. The format is the one the vault's
`screening-room-inbox` skill reads. `rate` is a rating for a book already on
the Read shelf, new or changed. A saved passage is a `note`: the words as a
quotation, then your thought, with the place in `progress`.

## Development

```bash
npm install
npm run dev                                  # development server
npm run check                                # svelte-check and TypeScript
npm test                                     # unit tests (vitest), on the sample vault
npm run coverage                             # the same, writing coverage/lcov.info (CI sends it to Repowise)
BASE_PATH=/library/ npm run build            # production build in dist/
python3 tests/e2e/companion.py /tmp/shots    # browser tests: see tests/e2e/README.md
python3 tests/e2e/reader.py /tmp/shots       # the reader's; they can all run at once
python3 tests/e2e/listening.py /tmp/shots    # the narrator's
```
