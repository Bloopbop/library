import { describe, expect, it } from 'vitest';
import { FRAME, opening, sounds } from './mp4';

const HOLDS = ['moov', 'trak', 'mdia', 'minf', 'dinf', 'stbl', 'mvex', 'moof', 'traf'];
/** The names of the boxes in a file, those inside others after a dot, with where each one's contents are. */
function boxes(file: Uint8Array, from = 0, to = file.length, within = ''): Record<string, [number, number]> {
  const found: Record<string, [number, number]> = {};
  const view = new DataView(file.buffer);
  for (let at = from; at < to; ) {
    const length = view.getUint32(at);
    const name = within + String.fromCharCode(...file.subarray(at + 4, at + 8));
    expect(length).toBeGreaterThanOrEqual(8);
    expect(at + length).toBeLessThanOrEqual(to);
    found[name] = [at + 8, at + length];
    if (HOLDS.includes(name.split('.').at(-1)!)) Object.assign(found, boxes(file, at + 8, at + length, `${name}.`));
    at += length;
  }
  return found;
}

describe('sound as MP4', () => {
  it('opens with one track, described as 24 kHz AAC in one channel', () => {
    const file = opening(24_000);
    const found = boxes(file);
    expect(Object.keys(found)).toEqual(expect.arrayContaining(['ftyp', 'moov', 'moov.mvhd', 'moov.trak.mdia.minf.stbl.stsd', 'moov.mvex.trex']));
    const [from, to] = found['moov.trak.mdia.minf.stbl.stsd'];
    // The two bytes every AAC decoder starts from, after their tag and length.
    expect(Array.from(file.subarray(from, to)).join()).toContain([5, 2, 0x13, 0x08].join());
    expect(() => opening(12_345)).toThrow('12345 Hz');
  });
  it('says where each frame is, how long it is and when it plays', () => {
    const frames = [new Uint8Array([1, 2, 3]), new Uint8Array([4, 5])];
    const file = sounds(frames, FRAME * 10);
    const found = boxes(file);
    const view = new DataView(file.buffer);
    expect(view.getBigUint64(found['moof.traf.tfdt'][0] + 4)).toBe(BigInt(FRAME * 10));
    const [run] = found['moof.traf.trun'];
    expect([4, 8, 12, 16].map((at) => view.getUint32(run + at))).toEqual([2, found.mdat[0], 3, 2]);
    expect([...file.subarray(...found.mdat)]).toEqual([1, 2, 3, 4, 5]);
  });
});
