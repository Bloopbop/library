# Status

As of 2026-12-05, version 0.1.0 is in its first pull request. It carries over
the Screening Room app's tested data code (GitHub sync, the inbox notes, the
scanner, Open Library lookups) under the new design, and fixes how a
`*(contrarian)*` marker in the feed was read into the author's name.

## Waiting

- **The repository is still private.** GitHub reports `Bloopbop/library` as
  private, and Pages is free only for public repositories. Settings → General
  → Danger Zone → Change visibility → Public.
- **Pages.** Settings → Pages → Source: *GitHub Actions*. The first deploy runs
  when the pull request is merged.
- **On the phone.** Install from `https://bloopbop.github.io/library/`, enter
  `Bloopbop/book_brain`, paste the vault token (the Screening Room one works),
  and set the Obsidian vault name to `obsidian_books`. Then Settings → Run the
  check.
- **Retiring the Screening Room app.** Once Library has passed its check and a
  few real notes have been filed, uninstall the Screening Room app from the
  phone. Both write the same notes, so running both for a while is safe.

## Next

- **Rate older reads.** 46 of 57 read books have no rating. A screen to rate
  them in one run needs a new note action (`rate`) for an already shelved
  book, so it starts as a pull request to the vault's `screening-room-inbox`
  skill.
