import { parseBlob } from 'music-metadata';
import { capitalise } from '../lib/format';
import { readMp3 } from './mp3';
import { readMp4 } from './mp4';
import { asOneFile, secondsIn, type Sound } from './sound';
import type { Chapter } from './types';

/** What was found in the files of an audiobook. */
export interface Found {
  name: string;
  chapters: Chapter[];
  pieces: Piece[];
}

/** Part of an audiobook that can be kept as one sound. */
export interface Piece {
  seconds: number;
  /**
   * Ways to keep it, the best first. Each is the same recording: joined, as an MP4 file or a
   * QuickTime one, or left as the files it came in. Which a browser plays has to be tried.
   */
  ways: { sound: Blob; seconds: number }[][];
}

interface Looked {
  file: File;
  /** Undefined for an MP4 file laid out in a way that can't be cut or joined. */
  sound?: Sound;
  seconds: number;
  title: string;
  album: string;
  chapters: Chapter[];
  /** Where it comes in the book, by its own account: the disc, then the track. */
  place?: number;
}

/** Looks through an audiobook's files. `progress` gets how much is done, from 0 to 1. */
export async function lookThrough(files: File[], progress: (done: number) => void = () => {}): Promise<Found> {
  const total = files.reduce((n, f) => n + f.size, 0);
  const looked: Looked[] = [];
  let before = 0;
  for (const file of files) {
    looked.push(await look(file, (bytes) => progress((before + bytes) / total)));
    before += file.size;
  }
  const parts = inOrder(looked);
  const names = partNames(parts);
  const chapters: Chapter[] = [];
  let at = 0;
  parts.forEach((part, i) => {
    const start = at;
    if (part.chapters.length) chapters.push(...part.chapters.map((c) => ({ ...c, at: c.at + start })));
    else if (parts.length > 1) chapters.push({ title: names[i], at });
    at += part.seconds;
  });
  return { name: parts[0].album || (parts.length === 1 ? parts[0].title : ''), chapters, pieces: piecesOf(parts) };
}

async function look(file: File, progress: (bytes: number) => void): Promise<Looked> {
  const start = new TextDecoder('latin1').decode(await file.slice(0, 12).arrayBuffer());
  if (start.startsWith('PK')) throw new Error(`${file.name} is a zip file. Open it in Files first, then choose what's inside.`);
  const mp4 = start.slice(4, 8) === 'ftyp';
  const sound = /^ftypaaxc?/.test(start.slice(4)) ? 'locked' : mp4 ? await readMp4(file) : /^(OggS|fLaC|RIFF)/.test(start) ? null : await readMp3(file, progress);
  if (sound === 'locked') throw new Error(`${file.name} is locked by the shop it came from, so only that shop's app can play it.`);
  if (!sound && !mp4) throw new Error(`Library can't play ${file.name}. It plays audiobooks in MP3, M4B and M4A files.`);
  const { common, format } = (await parseBlob(file, { duration: false, includeChapters: true, skipCovers: true, skipPostHeaders: true }).catch(() => undefined)) ?? {};
  const seconds = sound ? secondsIn(sound) : (format?.duration ?? 0);
  const chapters = (format?.chapters ?? []).map((c, i) => ({ title: c.title?.trim() || `Chapter ${i + 1}`, at: (c.start ?? 0) / (c.timeScale || 1) }));
  return {
    file,
    sound: sound ?? undefined,
    seconds,
    title: common?.title?.trim() ?? '',
    album: common?.album?.trim() ?? '',
    chapters: chapters.filter((c) => c.at < seconds).sort((a, b) => a.at - b.at),
    place: common?.trackNumber ? (common.discNumber ?? 0) * 10_000 + common.trackNumber : undefined,
  };
}

const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** By the numbers in the files if each has its own; else by name, with "Part 2" before "Part 10". */
export function inOrder<T extends { file: { name: string }; place?: number }>(parts: T[]): T[] {
  const numbered = parts.every((p) => p.place) && new Set(parts.map((p) => p.place)).size === parts.length;
  return parts.toSorted((a, b) => (numbered && a.place! - b.place!) || byName.compare(a.file.name, b.file.name));
}

/** What to call each file of a book: its title, or what sets its name apart from the others'. */
export function partNames(parts: { file: { name: string }; title: string }[]): string[] {
  const titles = parts.map(({ title }) => title.replace(/^\d{1,3}\s*[-–.:_]\s*(?=.*\p{L})/u, ''));
  if (titles.every(Boolean) && new Set(titles).size === titles.length) return titles;
  const names = parts.map(({ file }) => file.name.replace(/\.\w{2,4}$/, '').replace(/_/g, ' '));
  let same = 0;
  while (names.every((n) => same < n.length && n[same] === names[0][same])) same++;
  const shared = names[0].slice(0, same).replace(/\d+$/, '');
  const kind = /(chapter|part|disc|disk|cd|track|side)\W*$/i.exec(shared)?.[1] ?? 'part';
  return names.map((name, i) => {
    const own = name.slice(shared.length).replace(/^\W+|\s+$/g, '');
    if (/\p{L}/u.test(own)) return capitalise(own.replace(/^\d{1,3}\s*[-–.:]?\s*(?=.*\p{L})/u, ''));
    return `${capitalise(kind.toLowerCase())} ${Number(/\d+/.exec(own)?.[0] ?? i + 1)}`;
  });
}

/** Joins the files that can be: those of one kind that follow each other. */
function piecesOf(parts: Looked[]): Piece[] {
  const groups: Looked[][] = [];
  for (const part of parts) {
    const last = groups.at(-1);
    if (part.sound && last?.[0].sound?.kind === part.sound.kind) last.push(part);
    else groups.push([part]);
  }
  return groups.map((group) => {
    const seconds = group.reduce((n, p) => n + p.seconds, 0);
    const sounds = group.flatMap((p) => p.sound ?? []);
    const mp3 = sounds[0]?.mp3;
    const asTheyAre = group.map((p) => ({ sound: p.file.slice(0, p.file.size, mp3 ? 'audio/mpeg' : 'audio/mp4'), seconds: p.seconds }));
    if (!mp3 && group.length === 1) return { seconds, ways: [asTheyAre] };
    const joined = (mp3 ? (['mp4', 'quicktime'] as const) : (['mp4'] as const)).map((form) => [{ sound: asOneFile(sounds, form), seconds }]);
    return { seconds, ways: [...joined, asTheyAre] };
  });
}
