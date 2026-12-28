import { device } from '../lib/device';
import { oneSound } from '../lib/one-sound';
import { audiobooks, sounds } from '../lib/store';
import { allowedPlayer } from '../narrator/allow';
import { chapterAt, type Audiobook } from './types';

export const PLAYER_SPEEDS = [0.9, 1, 1.15, 1.3, 1.5, 1.75, 2];
export const BACK = 15;
export const ON = 30;
/** Seconds of listening between one note of the place and the next. */
const EVERY = 5;
/** Safari can lose hold of a file kept on the device, so it's opened again this many times before giving up. */
const TRIES = 4;

/** What to show on the lock screen. */
export interface About {
  title: string;
  author: string;
  cover: string;
}

export type Sleep = { minutes: number } | 'chapter' | null;

/** Plays one audiobook at a time, and goes on playing while the reader looks at other pages. */
class Player {
  book = $state.raw<Audiobook>();
  about = $state.raw<About>({ title: '', author: '', cover: '' });
  /** Where it is, in seconds from the start of the book. */
  at = $state(0);
  playing = $state(false);
  /** Whether the recording has been opened: a long one can take a few seconds. */
  ready = $state(false);
  failed = $state('');
  /** Playing stops after this many more seconds. Null: it doesn't. */
  sleepIn = $state<number | null>(null);
  sleep = $state.raw<Sleep>(null);
  chapter = $derived(this.book && chapterAt(this.book.chapters, this.at));

  private audio?: HTMLAudioElement;
  private url = '';
  /** Which of the book's tracks is loaded, and where it starts in the book. */
  private track = -1;
  private from = 0;
  private noted = 0;
  private tries = 0;
  private card?: MediaMetadata;
  /** The place asked for while a track is loading. */
  private wanted?: number;

  get speed(): number {
    return this.book?.speed ?? 1;
  }

  /** Where the chapter being heard starts and ends. */
  get span(): { from: number; to: number } {
    const all = this.book?.chapters ?? [];
    const next = all.find((c) => c.at > (this.chapter?.at ?? 0) + 0.05 && c.at > this.at);
    return { from: this.chapter?.at ?? 0, to: next?.at ?? this.book?.seconds ?? 0 };
  }

  /** Opens a book at its place, and plays it if `play`. Call it from the tap: a phone only lets sound start then. */
  async open(slug: string, about: About, play = false): Promise<void> {
    if (this.book?.slug !== slug || !this.book.tracks.length) {
      this.close();
      const book = await audiobooks.get(slug);
      if (!book?.tracks.length) return;
      this.book = book;
      this.failed = '';
      this.tries = 0;
      // From the start again, once it has been heard to the end.
      await this.seek(book.at >= book.seconds - 1 ? 0 : book.at);
    }
    this.about = about;
    if (play) this.play();
  }

  play = (): void => {
    if (!this.audio || !this.book) return;
    if (this.at >= this.book.seconds) return void this.seek(0).then(this.play); // Heard to the end: again.
    oneSound(this.pause);
    this.audio.play().catch((error: Error) => {
      if (error.name === 'NotAllowedError') this.fail('Tap Play to start.'); // Any other is dealt with where it happens.
    });
  };

  pause = (): void => this.audio?.pause();
  toggle = (): void => (this.audio?.paused ? this.play() : this.pause());
  back = (): Promise<void> => this.seek(this.at - BACK);
  on = (): Promise<void> => this.seek(this.at + ON);

  /** Moves to a place in the book, in seconds. */
  seek = async (seconds: number): Promise<void> => {
    const { book } = this;
    if (!book) return;
    const at = Math.max(0, Math.min(seconds, book.seconds - 0.5));
    this.at = at;
    let [track, from] = [0, 0];
    while (track < book.tracks.length - 1 && at >= from + book.tracks[track].seconds) from += book.tracks[track++].seconds;
    if (track === this.track && this.audio && this.wanted === undefined) this.audio.currentTime = at - from;
    else {
      this.wanted = at - from;
      if (track !== this.track) await this.load(track, from);
    }
    this.sleepBy();
    this.note();
    this.tellPhone();
  };

  setSpeed(speed: number): void {
    if (!this.book) return;
    this.book = { ...this.book, speed };
    if (this.audio) this.audio.defaultPlaybackRate = this.audio.playbackRate = speed;
    this.sleepBy();
    this.note();
    this.tellPhone();
  }

  setSleep(sleep: Sleep): void {
    this.sleep = sleep;
    this.sleepIn = sleep && sleep !== 'chapter' ? sleep.minutes * 60 : null;
    this.sleepBy();
  }

  /** Takes in a change made to the book: a passage saved, or its sound removed. */
  changed(book: Audiobook | undefined): void {
    if (book?.slug !== this.book?.slug) return;
    if (book?.tracks.length) this.book = book;
    else this.close();
  }

  close = (): void => {
    if (!this.book) return;
    this.note();
    this.audio?.pause();
    this.unload();
    this.book = undefined;
    this.playing = false;
    this.setSleep(null);
    if (!('mediaSession' in navigator) || navigator.mediaSession.metadata !== this.card) return;
    navigator.mediaSession.metadata = null;
    for (const action of ACTIONS) navigator.mediaSession.setActionHandler(action, null);
  };

  private async load(track: number, from: number): Promise<void> {
    const { book } = this;
    const resume = this.playing;
    [this.track, this.from, this.ready] = [track, from, false];
    if (!book) return;
    const { id } = book.tracks[track];
    const sound = await sounds.get(id);
    if (this.book?.tracks[this.track]?.id !== id) return; // Closed, or moved on, meanwhile.
    if (!sound) return this.fail(`The audiobook's sound isn't on this ${device} any more. Add its files again.`);
    const audio = (this.audio ??= this.start());
    URL.revokeObjectURL(this.url);
    audio.src = this.url = URL.createObjectURL(sound);
    audio.defaultPlaybackRate = audio.playbackRate = this.speed;
    audio.load();
    if (resume) this.play();
  }

  private start(): HTMLAudioElement {
    const audio = allowedPlayer();
    audio.addEventListener('loadedmetadata', () => {
      if (this.wanted !== undefined) audio.currentTime = this.wanted;
      this.wanted = undefined;
      this.ready = true;
    });
    audio.addEventListener('timeupdate', this.moved);
    audio.addEventListener('ended', this.ended);
    audio.addEventListener('play', () => {
      this.playing = true;
      this.failed = '';
      this.tellPhone();
    });
    audio.addEventListener('pause', () => {
      if (audio.ended) return; // Another track may follow.
      this.playing = false;
      this.note();
      this.tellPhone();
    });
    audio.addEventListener('error', () => {
      const { track, from, url } = this;
      if (!url || audio.src !== url) return;
      if (++this.tries >= TRIES) return this.fail("The audiobook couldn't be played. Close it and try again, or add its files again.");
      this.wanted = this.at - from;
      setTimeout(() => this.url === url && void this.load(track, from), 300);
    });
    for (const event of ['visibilitychange', 'pagehide']) window.addEventListener(event, this.note, true);
    return audio;
  }

  private unload(): void {
    this.track = -1;
    this.wanted = undefined;
    if (!this.audio) return;
    this.audio.removeAttribute('src');
    this.audio.load();
    URL.revokeObjectURL(this.url);
    this.url = '';
  }

  private moved = (): void => {
    const { audio, book } = this;
    if (!audio || !book || this.wanted !== undefined) return;
    const { at: before, chapter } = this;
    this.at = this.from + audio.currentTime;
    if (this.chapter !== chapter) this.tellPhone();
    const heard = this.at - before;
    if (audio.paused || heard <= 0 || heard > 5) return;
    if (Math.abs(this.at - this.noted) >= EVERY) {
      this.tries = 0;
      this.note();
    }
    if (this.sleepIn === null) return;
    this.sleepIn -= heard / audio.playbackRate;
    if (this.sleepIn > 0) return;
    this.setSleep(null);
    this.pause();
  };

  private ended = (): void => {
    const { book } = this;
    if (!book) return;
    if (this.track < book.tracks.length - 1) {
      this.wanted = 0;
      this.at = this.from + book.tracks[this.track].seconds;
      return void this.load(this.track + 1, this.at);
    }
    this.playing = false;
    this.at = book.seconds;
    this.setSleep(null);
    this.note();
    this.tellPhone();
  };

  /** How long until the end of the chapter, if that's when to stop. */
  private sleepBy(): void {
    if (this.sleep === 'chapter') this.sleepIn = Math.max(0.1, (this.span.to - this.at) / this.speed);
  }

  /** Keeps the place, and the speed. */
  private note = (): void => {
    const { book, at } = this;
    if (!book) return;
    this.noted = at;
    void audiobooks.change(book.slug, (kept) => ({ ...kept, at, speed: book.speed })).catch(() => {}); // Kept next time.
  };

  /** The lock screen's card: the chapter, the cover, and buttons that work. */
  private tellPhone(): void {
    if (!('mediaSession' in navigator) || !this.book) return;
    const session = navigator.mediaSession;
    if (this.playing) {
      const { title, author, cover } = this.about;
      const icon = { src: `${import.meta.env.BASE_URL}icons/icon-512.png`, sizes: '512x512', type: 'image/png' };
      this.card = session.metadata = new MediaMetadata({ title: this.chapter?.title || title, artist: author, album: title, artwork: cover ? [{ src: cover }] : [icon] });
      const does: Record<(typeof ACTIONS)[number], (details: MediaSessionActionDetails) => void> = {
        play: this.play,
        pause: this.pause,
        seekbackward: this.back,
        seekforward: this.on,
        seekto: ({ seekTime }) => void this.seek(this.span.from + (seekTime ?? 0)),
      };
      for (const action of ACTIONS) session.setActionHandler(action, does[action]);
    } else if (session.metadata !== this.card) return; // The narrator has it now.
    session.playbackState = this.playing ? 'playing' : 'paused';
    const { from, to } = this.span;
    session.setPositionState?.({ duration: Math.max(1, to - from), playbackRate: this.speed, position: Math.max(0, Math.min(this.at - from, to - from)) });
  }

  private fail(why: string): void {
    this.playing = false;
    this.failed = why;
  }
}

const ACTIONS = ['play', 'pause', 'seekbackward', 'seekforward', 'seekto'] as const;

export const player = new Player();
