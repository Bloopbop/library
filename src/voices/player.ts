import type { Narrator } from './narrator';
import type { Piece } from './passage';
import type { Part } from './run';
import { levelFor, pace, wav } from './sound';

/** Seconds of quiet after a piece, and after the end of a paragraph. */
const PAUSE = { piece: 0.35, paragraph: 0.7 };

/** Settles when `event` happens, or straight away once stopped. */
function until(target: EventTarget, event: string, stop: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (stop.aborted) return resolve();
    target.addEventListener(event, () => resolve(), { once: true });
    stop.addEventListener('abort', () => resolve(), { once: true });
  });
}

/** The passage in a downloaded voice, through one audio element: that's what a phone lets play on with the screen off. */
export function spoken(pieces: Piece[], narrator: Narrator, voice: string, audio: HTMLAudioElement, stop: AbortSignal): Part[] {
  let level = 0;
  return pieces.map((piece) => {
    let url = '';
    return {
      async ready() {
        const { sound, seconds } = await narrator.say(piece, voice, stop);
        const paced = pace(sound, piece.last ? PAUSE.paragraph : PAUSE.piece);
        level ||= levelFor(sound);
        url = URL.createObjectURL(wav(paced, level));
        return { lasts: paced.samples.length / paced.rate, madeIn: seconds };
      },
      async play(started) {
        const ended = until(audio, 'ended', stop);
        audio.src = url;
        await audio.play();
        started();
        await ended;
        if (stop.aborted) audio.pause();
        URL.revokeObjectURL(url);
      },
    };
  });
}

/** The passage in one of the phone's own voices, which play themselves. */
export function spokenByPhone(pieces: Piece[], voice: SpeechSynthesisVoice, stop: AbortSignal): Part[] {
  return pieces.map((piece) => ({
    play: (started) =>
      new Promise((resolve, reject) => {
        const words = new SpeechSynthesisUtterance(piece.text);
        words.voice = voice;
        words.lang = voice.lang;
        words.onstart = started;
        words.onend = () => resolve();
        words.onerror = ({ error }) => (stop.aborted ? resolve() : reject(new Error(`The phone's voice stopped (${error}).`)));
        stop.addEventListener('abort', () => (speechSynthesis.cancel(), resolve()), { once: true });
        speechSynthesis.speak(words);
      }),
  }));
}
