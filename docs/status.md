# Status

As of 2026-12-28, version 0.3.2 is live at
`https://bloopbop.github.io/library/`. To read has a Newest and an Author
order, book pages give the genre, and blurbs leave out the vault's source
notes. The app shows nothing about books on hand. The installed app on the phone
updates itself to it. The device check last passed on 0.1.0.

Repowise indexes the repository for Claude, checks each pull request with its
PR bot (free checks, no AI review), and takes a test coverage report from
every CI run.

## Waiting

- **The reader (0.4.0)** is on a branch for the owner to test and merge. It opens
  EPUBs from the vault's `raw/`, keeps the place, saves passages to the vault and
  copies them for Claude. Only the phone can show whether selecting words with
  Android's own handles and swiping between pages feel right.
- **Passages on other shelves.** The app now sends a `note` for books on To read
  and Read, not only the desk. The owner should check that the vault's
  `screening-room-inbox` skill files those.
- **Listening** comes next: `docs/requirements.md`, step 2.
- **The user guide** (a Claude doc, "Library app user guide") has suggested
  edits for 0.3.2, which is now live, so they can be accepted. It needs a part on
  the reader once 0.4.0 is live.
