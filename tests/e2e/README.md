# Browser test

`companion.py` tests the built app in Chrome with Playwright for Python, on a
360 × 780 screen like the Galaxy S24's. It
stands in for GitHub with an in-memory copy of `tests/sample-vault`, a small
vault written by hand. It also stands in for Open Library with hand-written
answers, for the camera with Chrome's fake device, and for the barcode reader
with a scripted one. Nothing reaches a real vault or service.

```bash
pip install playwright        # once; add --break-system-packages where pip asks
python3 tests/e2e/companion.py /tmp/shots              # screenshots go in the folder named
python3 tests/e2e/companion.py /tmp/shots /tmp/dist    # optional: where to put the build
```

Run it from the repository root. It builds the app with the `/library/`
base, serves it with `vite preview` on port 4201, and prints one PASS or FAIL
line per check (103 in all), saving screenshots of each screen. It exits non-zero if any check fails. It uses
Google Chrome at `CHROME_PATH`, or `/usr/bin/google-chrome`, or else
Playwright's own Chromium (`python3 -m playwright install chromium`).

It covers:
- setup and a refused token
- reading the vault (never `raw/`)
- every kind of note, and taking notes back
- Claude filing notes
- the shelves: ghosts for books on their way, spines, ordering and search,
  To read by date or author and narrowed to the books on hand, search by
  genre, and the Passed titles looked up on Open Library once
- the rating, by keyboard and by tap, in half points
- rating older reads: the run, Undo, Don't remember it, Change rating on a
  book page, ratings waiting on their spines, and Claude filing them
- scanning and lookups, including a barcode that isn't an ISBN and a reader that fails on every frame
- the book page (Open in Obsidian, your words, its neighbours, its genre,
  whether it is on hand, and a blurb without its source note) and its way
  back, the shelf tabs on a 360-pixel screen, and the scout once everything
  is screened
- the dark theme, kept on the phone
- working with GitHub out of reach, and going offline
- the device check
- *Forget this vault* leaving other apps' storage on the same site alone

When a change alters something the test looks for, update the test in the same
pull request.
