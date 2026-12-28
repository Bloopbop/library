# How audiobooks work

The reader adds an audiobook's files on its book page. They stay on that phone or
iPad: a long book is hundreds of megabytes, and GitHub refuses files over 100 MB.

## Keeping one

- **Looking through it.** `look-worker.ts` reads the files: the title, number and
  chapters each gives for itself (with [music-metadata](https://github.com/Borewit/music-metadata),
  MIT), and where every piece of sound in it lies. The files are other people's, so this
  happens in a worker with no storage and no network but this site.
- **Joining it.** Android stops a page with the screen off when its sound ends, so a book in
  40 files is joined into one, without changing the sound: only a new index is written, in
  front of the same bytes. MP3s are put in an MP4 file; if the browser can't play that, in a
  QuickTime one; and if it can't play that either, they're left as they came and played one
  after another. Files of different kinds can't be joined. The book page says when a book is
  in parts.
- **Exact places.** An MP3 has no index, so a browser guesses where a minute is, by up to 5
  seconds in one try. The new index says exactly, so a clip holds the seconds that were heard.
- **Storage.** `audiobooks` has a record for each book (chapters, place, speed, passages) and
  `sounds` has the sound. Removing the sound keeps the place and the passages; adding the
  files again goes on from there.

## Playing it

`player.svelte.ts` is one player for the whole app, so it goes on while the reader looks at
other pages. Whatever starts to play stops whatever was playing (`src/lib/one-sound.ts`).
Safari can lose hold of a file kept on the device, so the player opens it again, up to three
times, before it gives up.

## The last 30 seconds

The clip is cut out of the book as it is, then written down on the phone: the sound never
leaves it. `hearing.ts` turns the sound into what the model listens to and its answers into
words; `hear-worker.ts` runs the model, shut in like the narrator.

The model is [Parakeet TDT-CTC 110M](https://huggingface.co/nvidia/parakeet-tdt_ctc-110m) by
NVIDIA (CC BY 4.0), converted by OpenVoiceOS: 136.5 MB, English only, downloaded once and
checked against the exact files named in `speech.ts`. Tried on 2026-12-28 on 73 short
recordings from LibriVox books (LibriSpeech), in Chromium on a computer:

| Model | Words wrong | Speed |
|---|---|---|
| **Parakeet TDT**, 8-bit (in use) | 4.6% | About 8 times faster than speech, on 2 cores |
| The same, 4-bit | 4.8% | About the same |
| Parakeet CTC, 8-bit | 5.3%, and it stuttered | About 15 times faster, on 4 cores |

Most of what it gets wrong is unusual names, so the reader can put the words right before
they're sent, and the note tells Claude they were written down by the app. In the app, a
30-second clip took 5 seconds in Chromium and 7 in WebKit, on that computer.
