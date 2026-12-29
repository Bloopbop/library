# How loans and passages from elsewhere work

Loans, streams and paper books are read or played outside the app. Library links to them, and
takes in what the reader saves from them. It signs in to none of them.

## Finding a book

Each book page has links that look for the book in the reader's libraries and apps
(`src/lib/borrow.ts`). The reader adds a library in Settings by its address: its page at
libbyapp.com, its overdrive.com site, or its page at ebook.yourcloudlibrary.com. Which
libraries and apps they use is kept on that phone or iPad only, and never in this repository.

The links are web addresses that Libby's and hoopla's own apps also answer to, so they should open
in the app when it's installed. Whether they do from the installed Library app hasn't been tried
on a phone or iPad yet. Spotify's search address isn't in its documentation, so it could change.

## Highlights from Libby

Libby exports a loan's highlights and notes: in the book's Reading Journey, *Actions*, *Export
Reading Data*, then *JSON*. The Reading Journey is under *Manage Loan* on the shelf, or behind the
book's cover in the catalogue once it's returned. `src/lib/libby.ts` reads that file.

- They go to the vault as one ordinary `note`: where each is, its words as a quotation, and the
  thought written in Libby. Claude has one thing to file.
- The phone remembers when the newest one sent was made, so bringing the same book in again offers
  only what's new. All of them can still be brought in.
- An audiobook's marks have a place and a note, and no words.
- Libby opens the file at an address of its own. A browser that shows it there shares only that
  address, so the app says to save the file or copy all of it. It never fetches the address itself.

## Photos of pages

*Save a passage*, on the page of a book that's been started, reads the words in a photo. The
photo never leaves the phone, and isn't kept.

`read-worker.ts` runs the model, shut in like the narrator: no storage, and no network but this
site. `lines.ts` finds the lines of print, however the page leans or curves, and cuts each out
straight. `words.ts` turns the model's answers into letters, and the lines into paragraphs: words
divided at the end of a line are joined, and page numbers and running titles left out. A photo taken
sideways or upside down is turned. Then the reader taps the first word they want, and the last.

The model is [PP-OCRv6 small](https://huggingface.co/PaddlePaddle/PP-OCRv6_small_rec_onnx) by
PaddlePaddle (Apache 2.0): 31.2 MB, downloaded once and checked against the exact files named in
`model.ts`. Tried on 2026-12-28 on 12 phone photos of printed pages from
[SmartDoc 2015](https://huggingface.co/datasets/dronefreak/SmartDoc2015-OCR) (CC BY 4.0), on a computer:

| Model | Characters wrong, on average | The worst photo, out of focus |
|---|---|---|
| **PP-OCRv6 small** (in use) | 0.6% | 5.7% |
| PP-OCRv6 tiny | More, and 5.7% on a photo the small one read well | 31.9% |

In the app, a page took 10 seconds in Chromium and 16 in WebKit, on that computer. Quotation marks
often come out straight, not curled, and an apostrophe can go missing, so the reader can put
the words right before they're sent. The letters it's allowed are the ones English and other
Latin-alphabet books use.

## Shared by another app

On Android, the installed app is in the Share list (`share_target`, in `vite.config.ts`): for words,
a photo, or Libby's file. Android sends them as a form to `/library/share`. The service worker keeps
the form, opens the app at `#/shared`, and the app takes it from there once
(`src/lib/arrivals.ts`). Any site could send such a form, so what arrives is only ever shown and
put in a box: nothing is sent to the vault until the reader sends it.

An iPad's Share list has no web apps in it. There, copy and paste, or choose the file or photo.

Words from Apple Books come with the book's name and a notice, which are taken off. A web page's
address goes in *Where it is*.
