# The voice test

A page at `/library/voices/`, opened from Settings, to choose the narrator for
Library by ear on the phone (step 2 of `requirements.md`). It is temporary.

It reads the same half minute of *The War of the Worlds* (1898, public domain)
in each free voice, turned to the same volume, and says how soon the first words
came and how fast the phone made them. A longer passage, two to three
minutes, shows whether a voice carries on with the screen off. *Copy the results* gives
text to paste to Claude.

| | Download | Voices | Speed in the test container |
|---|---|---|---|
| Pocket TTS, through `pocket-tts-fast` | 125.5 MB | 4 LibriVox readers, Peter Yearsley first | 2.2 times as fast as speech |
| Supertonic 3 | 398.4 MB | 10 | 1.4 times |
| Kokoro 82M | 92.4 MB | 7 of its 28 English voices | 1.7 times |
| The phone's own | none | what the phone has | not measured |

The speeds are from headless Chromium on 2026-12-28, using four threads of a
2.1 GHz server processor, one run each. Only the phone can give its own.

## Good to know

- Everything runs on the processor. The graphics chip wasn't tried.
- Kokoro reads sounds, not letters. The sounds for this passage were worked out
  beforehand with eSpeak NG, whose licence is GPL-3.0. Kokoro as the narrator
  would need eSpeak NG, or something in its place, in the app itself.
- Supertonic's licence (OpenRAIL-M) restricts some uses, none of them reading
  your own books to yourself.
- `pocket-tts-fast` is an early version by one person, pinned to an exact one.
- The four LibriVox voices in `public/voices/readers/` were made from the CC0
  recordings in Hugging Face's `kyutai/tts-voices`, folder `voice-zero`, with
  the model's own encoder.

## How it's kept apart from the token

The voices' code is other people's, and this page shares its address with the
app's database, where the GitHub token is. So:

- that code runs only in a worker, where storage is taken away before it loads
  (`src/voices/no-storage.ts`);
- the worker's policy, added by `public/voices/sw.js`, lets it connect to this
  site and nothing else. Without that service worker the voices don't run;
- the page does the downloading, and refuses any file whose size or SHA-256
  isn't the one in `src/voices/engines.ts`.

`tests/e2e/voices.py` checks all three.

## Taking it out

Once the narrator is chosen, remove the link in `src/views/Settings.svelte`,
`voices/`, `public/voices/readers/`, `tests/e2e/voices.py`, this file, what the
reader doesn't use of `src/voices/`, and the parts for it in `vite.config.ts`.
Then replace `public/voices/sw.js` with one that unregisters itself, because a
phone keeps a service worker whose file is gone, and have the app delete the
`library-voice-test` cache and `localStorage` entry.
