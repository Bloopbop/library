# Browser tests

Four scripts test the built app with Playwright for Python. Three use Chrome, on a
360 × 780 screen like the Galaxy S24's: `companion.py` for the shelves, notes and
scanner, `reader.py` for reading books, and
`listening.py` for the narrator. `ipad.py` does the reading and listening again in
WebKit, Safari's engine, on an 820 × 1180 screen like the iPad A16's. `harness.py` is what they share, and
`sample_epub.py` makes the reader's books, every word of them made up.

They stand in for GitHub with an in-memory copy of `tests/sample-vault`, a small
vault written by hand. `companion.py` also stands in for Open Library with
hand-written answers, for the camera with Chrome's fake device, and for the
barcode reader with a scripted one. Nothing reaches a real vault or service.

```bash
pip install playwright        # once; add --break-system-packages where pip asks
python3 tests/e2e/companion.py /tmp/shots              # screenshots go in the folder named
python3 tests/e2e/reader.py /tmp/shots                 # they can all run at the same time
python3 tests/e2e/listening.py /tmp/shots
python3 tests/e2e/ipad.py /tmp/shots
python3 tests/e2e/companion.py /tmp/shots /tmp/dist    # optional: where to put the build
```

Run them from the repository root. Each builds the app with the `/library/` base,
serves it with `vite preview` (ports 4201 to 4206), and prints one PASS or FAIL
line per check (101, 36, 42 and 27), saving screenshots of each screen. Each exits non-zero
if any check fails. They use Google Chrome at `CHROME_PATH`, or `/usr/bin/google-chrome`, or else
Playwright's own Chromium (`python3 -m playwright install chromium`). `ipad.py` needs
Playwright's WebKit (`python3 -m playwright install --with-deps webkit`).

`companion.py` covers:
- setup and a refused token
- reading the vault (never `raw/`)
- every kind of note, and taking notes back
- Claude filing notes
- the shelves: ghosts for books on their way, spines, ordering and search,
  To read by date or author, search by genre, nothing about books on hand,
  and the Passed titles looked up on Open Library once
- the rating, by keyboard and by tap, in half points
- rating older reads: the run, Undo, Don't remember it, Change rating on a
  book page, ratings waiting on their spines, and Claude filing them
- scanning and lookups, including a barcode that isn't an ISBN and a reader that fails on every frame
- the book page (Open in Obsidian, your words, its neighbours, its genre,
  and a blurb without its source note) and its way
  back, the shelf tabs on a 360-pixel screen, and the scout once everything
  is screened
- the dark theme, kept on the phone
- working with GitHub out of reach, and going offline
- the device check
- *Forget this vault* leaving other apps' storage on the same site alone

`reader.py` covers:
- finding a book's EPUB by name or by choice, and fetching it only when opened
- turning pages by tap, swipe, key and button, and keeping the place
- saving a passage, its note in the vault, its highlight, Undo and removing it
- Copy for Claude, the contents, the text size and the dark theme
- a page that tries to run code and reach the network: nothing runs, and a real
  listening socket hears no connection
- endnotes, without losing the place
- locked books, books out of reach, and removing the copies on the phone
- starting the installed app and opening a book with the site shut down

`listening.py` covers:
- the narrator's own code finding no storage and connecting to nothing but this site,
  and refusing a file that isn't the one expected
- clearing up after the voice test of 0.4.1
- with a stand-in that hums: what is said and what is left out, the page turning with
  the voice and turned away from it, Pause, Back 15 seconds
- another narrator and speed, for one book and for all, and hearing a sample
- two quick taps on Listen starting one voice, and closing the book or going back
  before the voice starts leaving none
- the screen off: the sound neither stops nor ends
- keeping the place, an error part way, and the end of the book
- how the last listening went, even one cut off, and copying it
- starting the narrator with the site shut down

`ipad.py` covers:
- the app being allowed several processor cores in Safari too, and covers showing
- the layer that hears touches over the page, with the page still unable to run code or
  reach the network
- taps, swipes, holding a word, dragging an end, dragging with a trackpad, links and
  highlights, and the note a passage makes
- two pages side by side when held sideways
- the narrator in AAC, in the player started by the tap; the screen off; Pause;
  another narrator and speed

WebKit on a computer isn't Safari on an iPad: how fast an iPad makes speech, and whether
it plays on when locked, can only be checked there.

`listening.py` downloads no voice either, so how the narrator sounds, how fast the phone makes speech, and
whether Android lets it play on with the screen really off can only be checked
by hand. Selecting words with Android's own handles can only be checked on the phone.

When a change alters something a test looks for, update the test in the same
pull request.
