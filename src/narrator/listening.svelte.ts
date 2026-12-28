import { oneSound } from '../lib/one-sound';
import { REACHED_END, record, STOPPED, type Log } from './last';
import { Narrator } from './narrator';
import type { Line, Script } from './script';
import { levelFor, pace } from './sound';
import { canStream, Stream } from './stream';

/** Seconds made ahead: enough for a phone that slows down with its screen off, without making much that is never heard. */
const AHEAD = 4 * 60;
const BACK = 15;

export const SPEEDS = [0.9, 1, 1.15, 1.3, 1.5];

/** Why the narrator can't run in this browser, or not yet. Empty if it can. */
export function cannotListen(): string {
  if (!canStream()) return "This browser can't play the narrator. It needs Chrome, or Safari 26 or later.";
  // The headers src/sw.js adds are missing: this is the app's first time open here.
  if (!crossOriginIsolated) return "The narrator isn't ready yet. Close Library, open it again, then try once more.";
  return '';
}

export interface Performance {
  script: Script;
  voice: string;
  speed: number;
  /** For the phone's lock screen. */
  title: string;
  author: string;
  /** Leaves the record of the last listening alone. */
  sample?: boolean;
  /** Told a few times a second how far through a line the voice is, from 0 to 1. */
  onmove?: (line: Line, fraction: number) => void;
  onend?: () => void;
}

/** The narrator at work: what is being read, and what the buttons do. */
export class Listening {
  /** Quiet while the narrator gets ready, and while the first words after a tap are made. */
  doing = $state<'getting' | 'making' | 'reading'>('getting');
  /** How much of the download is done, from 0 to 1. */
  got = $state(0);
  paused = $state(false);
  failed = $state('');

  private line?: Line;
  private stream?: Stream;
  private narrator?: Narrator;
  /** What has been made, and where it is in the stream. */
  private made: { line: Line; from: number; to: number }[] = [];
  private madeAll = false;
  /** How much to turn each voice up or down. */
  private levels = new Map<string, number>();
  private log?: Log;
  private closed = new AbortController();
  /** Stops what is being made, to go on from somewhere else. */
  private making = new AbortController();

  constructor(private what: Performance) {}

  /** Starts reading. Call it from a tap: a phone only lets sound start then. */
  async start(first: Line): Promise<void> {
    const { voice, speed, sample } = this.what;
    const { signal } = this.closed;
    try {
      const why = cannotListen();
      if (why) throw new Error(why);
      oneSound(this.pause);
      if (!sample) this.log = record(voice, speed);
      // Playing already, quietly, while the narrator gets ready: the screen may go off before the first word.
      this.stream = await Stream.open();
      if (signal.aborted) return this.stream.close();
      const { audio } = this.stream;
      audio.playbackRate = speed;
      audio.addEventListener('timeupdate', this.moved);
      audio.addEventListener('pause', this.played);
      audio.addEventListener('play', this.played);
      document.addEventListener('visibilitychange', this.seen);
      this.seen();
      this.onLockScreen();
      this.narrator = await Narrator.start((fraction) => (this.got = fraction), signal);
      await this.readFrom(first);
    } catch (error) {
      this.fail(error);
    }
  }

  toggle = (): void => {
    const { audio } = this.stream ?? {};
    if (!audio?.paused) return this.pause();
    oneSound(this.pause);
    void audio.play().catch((error) => this.fail(error));
  };

  private pause = (): void => this.stream?.audio.pause();

  /** Back to the start of the line that was being read 15 seconds ago. */
  back = (): void => {
    if (!this.stream) return;
    const { audio, start } = this.stream;
    const kept = this.made.filter((m) => m.from >= start);
    const { from } = kept.findLast((m) => m.from <= audio.currentTime - BACK * audio.playbackRate) ?? kept[0] ?? { from: Infinity };
    if (from < audio.currentTime) audio.currentTime = from;
  };

  /** Another narrator goes on from the start of this line. */
  setVoice(voice: string): void {
    if (voice === this.what.voice) return;
    this.what.voice = voice;
    this.log?.change({ voice });
    if (this.narrator && this.line) this.readFrom(this.line).catch((error) => this.fail(error));
  }

  setSpeed(speed: number): void {
    this.what.speed = speed;
    this.log?.change({ speed });
    if (this.stream) this.stream.audio.playbackRate = speed;
  }

  close(why = STOPPED): void {
    if (this.closed.signal.aborted) return;
    this.closed.abort();
    this.making.abort();
    this.log?.end(why, this.stream?.audio.currentTime ?? 0);
    document.removeEventListener('visibilitychange', this.seen);
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = null;
      for (const action of ['play', 'pause', 'seekbackward'] as const) navigator.mediaSession.setActionHandler(action, null);
    }
    this.narrator?.close();
    this.stream?.close();
  }

  private async readFrom(line: Line): Promise<void> {
    const { stream } = this;
    if (!stream) return;
    this.making.abort();
    const { signal } = (this.making = new AbortController());
    this.line = line;
    this.doing = 'making';
    this.madeAll = false;
    await stream.cut();
    if (signal.aborted) return;
    this.made = this.made.filter((m) => m.to <= stream.audio.currentTime);
    this.make(line, signal).catch((error) => {
      if (!signal.aborted) this.fail(error);
    });
  }

  /** Makes line after line, staying a few minutes ahead of the voice. */
  private async make(first: Line, signal: AbortSignal): Promise<void> {
    const { narrator, stream } = this;
    const { script, voice } = this.what;
    if (!narrator || !stream) return;
    for (let line: Line | undefined = first; line; line = await script.after(line)) {
      while (stream.ahead > AHEAD * stream.audio.playbackRate) await new Promise((resolve) => stream.audio.addEventListener('timeupdate', resolve, { once: true }));
      if (signal.aborted) return;
      const { sound, seconds } = await narrator.say(line.text, voice, signal);
      if (signal.aborted) return;
      const level = this.levels.get(voice) ?? levelFor(sound);
      // A word or two is too little to judge a voice's volume by.
      if (sound.samples.length > sound.rate * 2) this.levels.set(voice, level);
      const { from, to } = await stream.add(pace(sound, line.pause), level);
      if (signal.aborted) return;
      this.made.push({ line, from, to });
      this.log?.made(to - from, seconds);
      if (this.made.length > 300) this.made = this.made.filter((m) => m.to > stream.start);
    }
    this.madeAll = true;
  }

  private moved = (): void => {
    const { stream, made } = this;
    if (!stream || this.closed.signal.aborted) return;
    const now = stream.audio.currentTime;
    const current = made.findLast((m) => m.from <= now);
    this.log?.heard(now, !!current && now < current.to, stream.audio.paused);
    if (this.madeAll && current === made.at(-1) && now >= (current?.to ?? 0)) {
      this.close(REACHED_END);
      return this.what.onend?.();
    }
    if (!current || now > current.to + 0.1) return; // Quiet, while the next words are made.
    if (this.doing === 'making' && current.line !== this.line) return; // The end of what was being read before.
    this.doing = 'reading';
    this.line = current.line;
    // The quiet after a line isn't part of it.
    this.what.onmove?.(current.line, (now - current.from) / Math.max(0.1, current.to - current.from - current.line.pause));
  };

  /** The phone can pause it too: for a call, or from the lock screen. */
  private played = (): void => {
    if (this.closed.signal.aborted || !this.stream) return;
    this.paused = this.stream.audio.paused;
    this.log?.heard(this.stream.audio.currentTime, this.doing === 'reading', this.paused);
  };

  private seen = (): void => this.log?.screen(document.hidden, this.stream?.audio.currentTime ?? 0);

  private onLockScreen(): void {
    if (!('mediaSession' in navigator)) return;
    const { title, author } = this.what;
    navigator.mediaSession.metadata = new MediaMetadata({ title, artist: author, album: 'Library', artwork: [{ src: `${import.meta.env.BASE_URL}icons/icon-512.png`, sizes: '512x512', type: 'image/png' }] });
    navigator.mediaSession.setActionHandler('play', this.toggle);
    navigator.mediaSession.setActionHandler('pause', this.toggle);
    navigator.mediaSession.setActionHandler('seekbackward', this.back);
  }

  private fail(error: unknown): void {
    if (this.closed.signal.aborted) return;
    this.failed = error instanceof Error ? error.message : String(error);
    this.close(this.failed);
  }
}
