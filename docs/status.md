# Status

As of 2026-12-06, version 0.2.0, with the Rate older reads run, is live at
`https://bloopbop.github.io/library/`. The installed app on the phone updates
itself to it. The device check last passed on 0.1.0.

Repowise indexes the repository for Claude, checks each pull request with its
PR bot (free checks, no AI review), and takes a test coverage report from
every CI run.

## Waiting

- **The vault's rate note.** `Bloopbop/book_brain` pull request #3 teaches
  the `screening-room-inbox` skill the new `rate` note. 0.2.0 is live:
  merge it before the first rating from the Rate older reads run, so Claude
  knows the note when it arrives.
- **The first notes filed.** `Bloopbop/book_brain` pull request #4 is
  Claude's inbox step for the four notes waiting since Dec 2 (a past read,
  an added book and two holds). Once it is merged, the app shows none of
  them as waiting.
- **Retiring the Screening Room app.** After pull request #4 is merged and
  the app shows nothing waiting, uninstall the Screening Room app from the
  phone. Both write the same notes, so running both until then is safe.
