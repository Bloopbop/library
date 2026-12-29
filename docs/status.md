# Status

As of 2026-12-29, version 0.8.0 is live at
`https://bloopbop.github.io/library/`. It opens EPUBs and PDFs from the vault's `raw/`,
reads them aloud as Peter Yearsley or another narrator, keeps the place, saves
passages to the vault and copies them for Claude. The installed app on the phone
updates itself. The device check last passed on 0.1.0.

Repowise indexes the repository for Claude, checks each pull request with its
PR bot (free checks, no AI review), and takes a test coverage report from
every CI run.

Version 0.6.0 brought reading and listening to the owner's iPad, in Safari.

Version 0.7.0 opens PDFs too: as words that can be marked and read aloud, or as their
printed pages. It also mended the reading screen, which a long chapter name made wider
than the phone.

Version 0.8.0 plays audiobook files the owner adds on a book page, and saves the last 30
seconds of one as a passage (`docs/audiobooks.md`).

Version 0.9.0, on its branch and waiting to be merged, is for loans, paper books and other apps: links
to the owner's libraries and apps, highlights from Libby, and passages from photos, pasting and Android's Share.
It is the last step in `docs/requirements.md` that was agreed.

## Waiting

- **How fast the phone makes speech.** Listening reads on with the screen off
  (confirmed on 0.5.0), but the copied result came without its details, which 0.5.1
  should fix. After the next listening, the owner pastes Settings, Listening, *Copy for
  Claude* to Claude.
- **A longer try on the iPad.** Listening works there: on 0.8.0 it read on for 2 minutes with the
  screen off, and made speech 2.8 times as fast as it's spoken. Still to find out:
  whether it reads on for half an hour or more, whether choosing words by holding feels
  right, and whether the installed app turns sideways.
- **A try with real PDFs.** The words of a PDF are worked out from where its letters are
  on the page, tried on made-up books and four public ones. The owner opens a few of theirs, looks
  for joined or broken paragraphs, and says which. On the iPad, pinching a printed page
  larger can only be checked by hand.
- **A try with a real audiobook.** 0.8.0 was tested with made-up sounds, and
  in Safari's engine on a computer only. On the phone: whether it plays on with the screen off, and how
  long the words of a clip take. On the iPad: whether a long book in MP3 files plays, whether
  its book page says that it's in parts, and whether it plays on when locked.
- **A try with loans, once 0.9.0 is live** (`docs/loans.md`). On the phone and the iPad: whether the links
  open Libby, hoopla and the others in their apps; what opens when Libby exports as JSON, and whether
  it can be saved or copied; and how well and how fast a photo of a page is read. On the phone:
  whether Library is in the Share list. Android can take a day or more to add it after the app updates.
- **The reader** needs a look on the phone: whether selecting words with Android's
  own handles and swiping between pages feel right.
- **Passages on other shelves.** The app now sends a `note` for books on To read
  and Read, not only the desk. The owner should check that the vault's
  `screening-room-inbox` skill files those, passages from audiobooks, whose place is a time and not a percentage, and
  highlights from Libby, which come many to a note.
- **The user guide** (a Claude doc, "Library app user guide") has suggested
  edits for 0.3.2, which is now live, so they can be accepted. It needs a part on
  reading and listening.
