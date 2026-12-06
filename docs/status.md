# Status

As of 2026-12-06, version 0.1.0 is live at `https://bloopbop.github.io/library/`
and installed on the phone. The repository is public, Pages deploys from
GitHub Actions on each merge to `main`, and the device check passed on the
phone: reading the vault, writing notes, barcode scanning, book lookups and
storage.

## Waiting

- **Repowise PR bot.** Repowise indexes this repository and answers Claude's
  questions about it. To get its checks on pull requests, install the
  Repowise PR bot on this repository:
  https://github.com/apps/repowise-bot/installations/new. CI uploads test
  coverage to Repowise on each run; once the bot is on, Claude can add the
  runtime evidence workflow too.

- **Retiring the Screening Room app.** Once Claude has filed a few notes sent
  from Library, uninstall the Screening Room app from the phone. Both write
  the same notes, so running both for a while is safe.

## Next

- **Rate older reads.** 46 of 57 read books have no rating. A screen to rate
  them in one run needs a new note action (`rate`) for an already shelved
  book, so it starts as a pull request to the vault's `screening-room-inbox`
  skill.
