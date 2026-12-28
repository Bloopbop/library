# Status

As of 2026-12-28, version 0.5.0 is live at
`https://bloopbop.github.io/library/`. It opens EPUBs from the vault's `raw/`,
reads them aloud as Peter Yearsley or another narrator, keeps the place, saves
passages to the vault and copies them for Claude. The installed app on the phone
updates itself. The device check last passed on 0.1.0.

Repowise indexes the repository for Claude, checks each pull request with its
PR bot (free checks, no AI review), and takes a test coverage report from
every CI run.

## Waiting

- **Listening** is for the owner to try on the phone: open a book, tap *Listen*, turn
  the screen off for a few minutes. The voice test (0.4.1) stopped each time; `docs/narrator.md` says what was changed and why. If it
  still stops, Settings, Listening, *Copy for Claude* has what is needed.
- **The reader** needs a look on the phone: whether selecting words with Android's
  own handles and swiping between pages feel right.
- **Passages on other shelves.** The app now sends a `note` for books on To read
  and Read, not only the desk. The owner should check that the vault's
  `screening-room-inbox` skill files those.
- **The user guide** (a Claude doc, "Library app user guide") has suggested
  edits for 0.3.2, which is now live, so they can be accepted. It needs a part on
  reading and listening.
