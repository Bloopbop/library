import type { Sound } from './sound';
import { opening, sounds } from './webm';

const TYPE = 'audio/webm; codecs="opus"';
const FRAME = 20; // milliseconds
/** What has been played is kept this long, for going back. */
const KEEP = 120;
/** With less than `left` seconds to play, quiet is `added`, so the sound never runs out. With the screen off, Chrome looks less often. */
const LOW = { left: 0.6, added: 1 };
const LOW_HIDDEN = { left: 2.5, added: 3 };
/** Chrome may not count total silence (below -72 dB) as playing. This is above that, and still too soft to hear. */
const HISS = 0.0008;

export function canStream(): boolean {
  return 'AudioEncoder' in window && 'MediaSource' in window && MediaSource.isTypeSupported(TYPE);
}

/**
 * One sound that never ends, made up of the narrator's sentences.
 *
 * A phone lets a page play on with the screen off only while something is
 * playing, and Android may refuse to start sound again once it has stopped. A
 * sound for each sentence stops at every full stop: in the voice test, Android
 * cut the narrator off a few seconds after the first one ended. So the
 * sentences are joined into one, with quiet while the next is being made.
 */
export class Stream {
  readonly audio = new Audio();
  private source = new MediaSource();
  private buffer!: SourceBuffer;
  private busy: Promise<unknown> = Promise.resolve();
  private address = URL.createObjectURL(this.source);
  private closed = false;
  private filling = false;
  /** Where the next sound goes, in seconds. */
  private end = 0;

  /** Starts playing at once: call it from a tap. */
  static async open(): Promise<Stream> {
    const stream = new Stream();
    const { audio, source } = stream;
    audio.preservesPitch = true;
    audio.src = stream.address;
    const playing = audio.play();
    playing.catch(() => {}); // Reported below, once there is something to play.
    if (source.readyState !== 'open') await new Promise((resolve) => source.addEventListener('sourceopen', resolve, { once: true }));
    stream.buffer = source.addSourceBuffer(TYPE);
    await stream.quiet(1);
    audio.addEventListener('timeupdate', stream.fill);
    audio.addEventListener('waiting', stream.fill);
    await playing;
    return stream;
  }

  /** How long the sound made so far lasts, from where it's playing. */
  get ahead(): number {
    return this.end - this.audio.currentTime;
  }

  /** Puts a sound after everything so far. Gives where it starts and ends. */
  add(sound: Sound, level = 1): Promise<{ from: number; to: number }> {
    return this.turn(async () => {
      const { head, frames } = await encode(sound, level);
      // Playing can have got past the end while this was being made.
      const from = Math.ceil(Math.max(this.end, this.audio.currentTime) * 50) / 50;
      if (!this.buffer.buffered.length && !this.end) await this.append(opening(head));
      await this.append(sounds(frames, Math.round(from * 1000), FRAME));
      this.end = from + (frames.length * FRAME) / 1000;
      const old = this.audio.currentTime - KEEP;
      if (this.buffer.buffered.length && this.buffer.buffered.start(0) < old - 30) await this.remove(0, old);
      return { from, to: this.end };
    });
  }

  /** Drops what hasn't been played, for the narrator to go on from somewhere else. */
  cut(): Promise<void> {
    return this.turn(async () => {
      const from = this.audio.currentTime + 0.2;
      if (this.end <= from) return;
      await this.remove(from, Infinity);
      const { buffered } = this.buffer;
      this.end = buffered.length ? buffered.end(buffered.length - 1) : from;
    });
  }

  /** The earliest moment that can still be played again. */
  get start(): number {
    const { buffered } = this.buffer;
    return buffered.length ? buffered.start(0) : this.audio.currentTime;
  }

  close(): void {
    this.closed = true;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    URL.revokeObjectURL(this.address);
  }

  private fill = () => {
    const { left, added } = document.hidden ? LOW_HIDDEN : LOW;
    if (this.audio.paused || this.filling || this.ahead > left) return;
    this.filling = true;
    void this.quiet(added)
      .catch(() => {})
      .finally(() => (this.filling = false));
  };

  private quiet(seconds: number) {
    return this.add({ samples: new Float32Array(24_000 * seconds).map(() => (Math.random() * 2 - 1) * HISS), rate: 24_000 });
  }

  /** One change at a time: the browser refuses a second while it's making the first. */
  private turn<T>(change: () => Promise<T>): Promise<T> {
    const done = this.busy.then(() => {
      if (this.closed) throw new Error('Stopped.');
      return change();
    });
    this.busy = done.catch(() => {});
    return done;
  }

  private append(bytes: BufferSource) {
    return this.settle(() => this.buffer.appendBuffer(bytes));
  }

  private remove(from: number, to: number) {
    return this.settle(() => this.buffer.remove(from, to));
  }

  private settle(change: () => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const { buffer } = this;
      const done = () => {
        buffer.removeEventListener('updateend', done);
        buffer.removeEventListener('error', broken);
        resolve();
      };
      const broken = () => {
        buffer.removeEventListener('updateend', done);
        reject(new Error("The phone couldn't play the narrator's sound."));
      };
      buffer.addEventListener('updateend', done, { once: true });
      buffer.addEventListener('error', broken, { once: true });
      change();
    });
  }
}

async function encode({ samples, rate }: Sound, level: number): Promise<{ head: Uint8Array; frames: Uint8Array[] }> {
  const frames: Uint8Array[] = [];
  let head: Uint8Array | undefined;
  let failed: Error | undefined;
  const encoder = new AudioEncoder({
    output(chunk, about) {
      const bytes = new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      frames.push(bytes);
      const { description } = about?.decoderConfig ?? {};
      if (description) head = ArrayBuffer.isView(description) ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength) : new Uint8Array(description);
    },
    error: (error) => (failed = error),
  });
  encoder.configure({ codec: 'opus', sampleRate: rate, numberOfChannels: 1, bitrate: 48_000 });
  const data = samples.map((s) => Math.max(-1, Math.min(1, s * level)));
  const sound = new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfChannels: 1, numberOfFrames: data.length, timestamp: 0, data });
  encoder.encode(sound);
  sound.close();
  await encoder.flush();
  encoder.close();
  if (failed) throw failed;
  if (!head) throw new Error("The phone couldn't make the narrator's sound.");
  return { head, frames };
}
