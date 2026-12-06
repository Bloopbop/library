# Status

As of 2026-12-06, version 0.1.0 is live at `https://bloopbop.github.io/library/`
and installed on the phone, and its device check passed. Version 0.2.0, with
the Rate older reads run, is in a pull request.

Repowise indexes the repository for Claude, checks each pull request with its
PR bot (free checks, no AI review), and takes a test coverage report from
every CI run.

## Waiting

- **The vault's rate note.** `Bloopbop/book_brain` pull request #3 teaches
  the `screening-room-inbox` skill the new `rate` note. Merge it before this
  app's 0.2.0, so Claude knows the note when the first one arrives.
- **Retiring the Screening Room app.** Once Claude has filed a few notes sent
  from Library, uninstall the Screening Room app from the phone. Both write
  the same notes, so running both for a while is safe.
