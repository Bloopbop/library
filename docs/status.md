# Status

As of 2026-12-19, version 0.3.0 is live at
`https://bloopbop.github.io/library/`. Books on hand come from `on_hand: true`
on their own pages, the On hand tab and the Ready to start shelf are gone, and
To read has an Author order and an On hand chip. The installed app on the
phone updates itself to it. The device check last passed on 0.1.0.

Repowise indexes the repository for Claude, checks each pull request with its
PR bot (free checks, no AI review), and takes a test coverage report from
every CI run.

## Waiting

- **Version 0.3.1, for the owner to merge.** Blurbs leave out the vault's
  source notes, such as "(from the publisher's blurb,
  [[src-library-batch-2026-11]])", which show as "src library batch 2026 11"
  on 116 books.
- **A vault branch, for the owner to merge.** It clears the reason "moved
  from the library catalog" on 114 books, so their pages drop the "Why it's
  on the list" section that repeated it.
- **The user guide** (a Claude doc, "Library app user guide") has suggested
  edits for 0.3.0 and 0.3.1, to accept: the 0.3.0 ones now, the blurb one
  once 0.3.1 is live.

Screening Room was uninstalled from the phone on 2026-12-06, once Claude had
filed the first notes sent from Library (`Bloopbop/book_brain` pull requests
#3 and #4). Its repository and its site at
`bloopbop.github.io/screening-room/` are still up; the site shares this app's
address, so the storage rules in `CLAUDE.md` still apply while it does.
