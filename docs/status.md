# Status

As of 2026-12-06, version 0.2.0, with the Rate older reads run, is live at
`https://bloopbop.github.io/library/`. The installed app on the phone updates
itself to it. The device check last passed on 0.1.0.

Repowise indexes the repository for Claude, checks each pull request with its
PR bot (free checks, no AI review), and takes a test coverage report from
every CI run.

## Waiting

- **Version 0.3.0, for the owner to test on the phone and merge.** On
  2026-12-19 the vault removed `wiki/library/library.md` and marked books on
  hand with `on_hand: true` on their own pages. Until 0.3.0 is live, 0.2.0's
  Ready to start shelf, On hand tab and On hand chip show nothing. 0.3.0
  reads the field, retires the tab and the shelf, and adds an Author order
  to To read.
- **Version 0.3.1, the next pull request, stacked on 0.3.0.** Blurbs leave
  out the vault's source notes, such as "(from the publisher's blurb,
  [[src-library-batch-2026-11]])", which showed as "src library batch 2026
  11" on 116 books.
- **The user guide** (a Claude doc, "Library app user guide") has suggested
  edits for 0.3.0, to accept once it is live.

Screening Room was uninstalled from the phone on 2026-12-06, once Claude had
filed the first notes sent from Library (`Bloopbop/book_brain` pull requests
#3 and #4). Its repository and its site at
`bloopbop.github.io/screening-room/` are still up; the site shares this app's
address, so the storage rules in `CLAUDE.md` still apply while it does.
