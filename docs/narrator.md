# The narrator

Library reads the vault's books aloud with a voice made on the phone: Pocket TTS
speaking as Peter Yearsley, a LibriVox reader, unless another narrator is
chosen. It costs nothing and, after one download of 125.5 MB, works offline.

## Changing the narrator

- **For one book:** while it reads, tap the narrator's name at the foot of the
  page. The new voice goes on from the same line. The speed is there too.
- **For every book:** Settings, Listening. *Hear* plays a few lines first. A
  book with its own choice keeps it.
- **Someone new:** a narrator is half a megabyte made from 5 to 30 seconds of clear
  reading. Ask Claude, with the recording or the reader's name, or run the script:

  ```bash
  pip install numpy onnxruntime scipy
  python3 scripts/add-narrator.py reading.wav jane_doe "Jane Doe" "Irish, brisk"
  ```

  It makes `public/narrators/jane_doe.npy` and prints the line to add to
  `VOICES` in `src/narrator/voices.ts`. The first in that list is the usual
  narrator. Only use a voice you may use: your own, one whose owner agreed, or a
  recording given to the public domain. Never leave the recording in this
  repository.
- **A better model:** `MODEL` in the same file fixes each file's address, size
  and SHA-256. A new version of Pocket TTS needs those, the encoder in
  `scripts/add-narrator.py`, and the narrators made again. Another kind of voice
  needs only a new `src/narrator/worker.ts`, answering the same messages.

The four narrators were made from the CC0 recordings in Hugging Face's
`kyutai/tts-voices`, folder `voice-zero`.

## How it reads

`script.ts` walks a page of the book and leaves out what isn't read aloud: printed
page numbers, note numbers, footnotes, hidden words. `text.ts` divides each
paragraph into sentences, divides long sentences where a reader would breathe, and
writes out what the voice gets wrong, such as numbers (`numbers.ts`) and "Capt."
`worker.ts` makes the speech, up to four
minutes ahead. `listening.svelte.ts` puts it together, and the reader underlines the
line being read, turns the pages and keeps the place.

## With the screen off

The voice test (0.4.1) stopped a few seconds after the screen went off, four times
out of four. It played each paragraph as a sound of its own, and it stopped just after
the first ended. The likely cause is that Android lets a page play on only
while something is playing.

So `stream.ts` plays one sound that starts with the tap and never ends: each line is
added to it, and a hiss too soft to hear fills any wait. Playing also shows on the
lock screen, with pause and back. With this, 0.5.0 read on with the screen off on the
owner's phone on 2026-12-28.

Settings, Listening, *Last time you listened* says how it went: how fast speech was
made, any waiting, and for how long it read with the screen off. It is written down as
it goes, so it is there even if it failed or the phone closed the app. One stopped
before its first words doesn't replace the one before.
*Copy for Claude* copies it.

If it ever stops: in Android's Settings, Apps, Chrome, Battery, choose
*Unrestricted*, and try again.

## On an iPad

It needs Safari 26 or later. On the owner's iPad on 2026-12-29 (0.8.0, Safari 27.2), the
first words took 4 seconds, speech was made 2.8 times as fast as it's spoken with the
screen on or off, and it read on for the 2 minutes the screen was off.

Four things differ from Chrome, all of them settled in Safari's engine (WebKit 26.6) on
a computer first:

- **Speed.** One processor core made speech 0.8 times as fast as it's spoken, and
  four made it 1.8 times as fast, so the headers below matter as much as on the phone.
- **The sound's format** is AAC in MP4 (`mp4.ts`). Opus, used in Chrome, is
  reported to play badly in Safari.
- **Permission to play.** Safari may refuse a sound that starts long after the tap that
  asked for it, so the player is started in the tap itself, empty (`allow.ts`).
- **Memory.** ONNX Runtime asks for the right to grow to 4 GB, which an iPad may
  refuse. `src/lib/memory.ts` asks again for half until it's allowed. The narrator uses 224 MB.

## How it's kept apart from the token

The code that makes the speech is other people's (`pocket-tts-fast`, an early
version by one person, pinned to an exact one, and ONNX Runtime), and the app's
database holds the GitHub token. So:

- that code runs only in a worker, where storage is taken away before it loads
  (`src/lib/no-storage.ts`);
- the worker's policy, added by the service worker `src/sw.js`, lets it connect to
  this site and nothing else;
- the page does the downloading, and refuses any file whose size or SHA-256 isn't
  the one in `voices.ts`.

`tests/e2e/listening.py` checks all three.

`src/sw.js` also adds the two headers that let the app use several processor cores,
which GitHub Pages can't send. Chrome gets the lenient form (`credentialless`). Safari
knows only the strict one (`require-corp`), so there covers are asked for with
`crossorigin`. Without them speech is several times slower, so the
narrator doesn't start: that happens only the first time the app is opened in a
browser, and opening it again puts it right.
