// How a paragraph is divided for reading aloud, and what is said for what is written.
import { numbersInWords } from './numbers';

/** A stretch of a paragraph, from one character to another, and what follows it. */
export interface Stretch {
  from: number;
  to: number;
  ends: 'phrase' | 'sentence' | 'paragraph';
}

/** Longer sentences are read in phrases, so the first words come soon and no phrase is too long for the voice. */
const LONG = 180;

/** Shortened words whose full stop doesn't end a sentence, and what to say when the voice wouldn't know. */
const SHORT: Record<string, string> = {
  Mr: '', Mrs: '', Ms: '', Dr: '', Prof: '', vs: '', 'e.g': 'for example', 'i.e': 'that is',
  St: 'Saint', Rev: 'Reverend', Capt: 'Captain', Col: 'Colonel', Gen: 'General', Lt: 'Lieutenant', Sgt: 'Sergeant', Hon: 'Honourable', Mt: 'Mount',
  Messrs: 'Messrs', Mme: 'Madame', Mlle: 'Mademoiselle', cf: 'compare', viz: 'namely',
}; // prettier-ignore
const SHORTENED = new RegExp(String.raw`(?:^|[^\p{L}.])(?:${Object.keys(SHORT).join('|').replaceAll('.', String.raw`\.`)}|\p{Lu}|(?:No|Vol|p|pp)(?=\.\s*$))\.\s*$`, 'u');

/** Shortened words that often do end a sentence. */
const LAST: Record<string, string> = { etc: 'et cetera', Co: 'Company', Ltd: 'Limited', Bros: 'Brothers', Jr: 'Junior', Sr: 'Senior', Esq: 'Esquire' };
const COUNTED: Record<string, string> = { No: 'number', Vol: 'volume', p: 'page', pp: 'pages' };

const splitter = new Intl.Segmenter('en', { granularity: 'sentence' });

/** Divides a paragraph into sentences, and long sentences into phrases. Stretches with nothing to say are left out. */
export function divide(paragraph: string): Stretch[] {
  const text = paragraph.replace(/\s/g, ' '); // A line break in the file isn't the end of a sentence.
  const sentences: [number, number][] = [];
  for (const { index, segment } of splitter.segment(text)) {
    const last = sentences.at(-1);
    if (last && SHORTENED.test(text.slice(...last)) && !startsAnew(text.slice(...last), segment)) last[1] = index + segment.length;
    else sentences.push([index, index + segment.length]);
  }
  const stretches = sentences.flatMap(([from, to]) => phrases(text, from, to)).filter(({ from, to }) => /[\p{L}\p{N}]/u.test(text.slice(from, to)));
  const last = stretches.at(-1);
  for (const [i, stretch] of stretches.entries()) {
    // “Is it late?” he asked: the sentence isn't over.
    if (stretch === last) stretch.ends = 'paragraph';
    else if (/^\p{Ll}/u.test(text.slice(stretches[i + 1].from))) stretch.ends = 'phrase';
  }
  return stretches;
}

/** "No. 7" and "Vol. II" go on, but "No. I wouldn't" doesn't; nor does "It was I. Then". */
function startsAnew(before: string, after: string): boolean {
  if (/(?:^|\W)No\.\s*$/.test(before)) return !/^\d/.test(after);
  if (/(?:^|\W)(?:Vol|pp?)\.\s*$/.test(before)) return !/^(?:\d|[IVXLC]+\b)/.test(after);
  return /(?:^|\s)I\.\s*$/.test(before) && !/^\p{Lu}\./u.test(after);
}

function phrases(text: string, from: number, to: number): Stretch[] {
  while (from < to && text[from] === ' ') from += 1;
  while (to > from && text[to - 1] === ' ') to -= 1;
  const found: Stretch[] = [];
  while (to - from > LONG) {
    const cut = from + breath(text.slice(from, to));
    found.push({ from, to: cut, ends: 'phrase' });
    from = cut;
    while (text[from] === ' ') from += 1;
  }
  if (to > from) found.push({ from, to, ends: 'sentence' });
  return found;
}

/** Where a reader would breathe in a long sentence: after its strongest pause that leaves neither side very short. */
function breath(sentence: string): number {
  const most = Math.min(LONG, sentence.length - 25);
  for (const pause of [/[;:][”’"')]*(?= )|\s?—|\s–(?= )/g, /,[”’"')]*(?= )|\)(?= )/g, / (?=(?:and|but|or|which|who|that|when|while|as|because|for|to|in|on|with|from) )/g]) {
    const ends = [...sentence.slice(0, most + 1).matchAll(pause)].map((m) => m.index + m[0].length).filter((at) => at > 50);
    if (ends.length) return ends.at(-1)!;
  }
  const space = sentence.lastIndexOf(' ', LONG);
  return space > 0 ? space : LONG;
}

/** What the voice is given to say. */
export function said(written: string): string {
  let text = written.replace(/\u00ad/g, '').replace(/\s+/g, ' ').trim();
  if (!/\p{Ll}/u.test(text)) {
    text = text.replace(/\p{Lu}{2,}/gu, (word) => (number(word) ? word : word[0] + word.slice(1).toLowerCase())); // A heading in capitals would be spelled out.
    text = text.replace(/^[IVXLC]+(?=\.?$)/, (n) => String(number(n) || n));
  }
  text = text.replace(/^(chapter|book|part|volume|act|scene|canto) ([IVXLC]+)\b/i, (all, name: string, n: string) => (number(n) ? `${name} ${number(n)}` : all));
  // What the voice gets wrong: ranges, the French Mr, dotted capitals, and numbers.
  text = text.replace(/(\d)–(?=\d)/g, '$1 to ');
  text = text.replace(/\b(?:(No)\. (?=\d)|(Vol|pp?)\. (?:(?=\d)|([IVXLC]+)\b))/g, (_, no: string, word: string, n = '') => `${COUNTED[no ?? word]} ${number(n) || n}`);
  text = text.replace(/\b(etc|Co|Ltd|Bros|Jr|Sr|Esq)\.(?=([ ,;:)])?)/g, (_, word: string, goesOn?: string) => LAST[word] + (goesOn ? '' : '.')).replaceAll(' & ', ' and ');
  text = text.replace(/(?<!\p{Lu}[\p{L}.]* )\bM\. (?=\p{Lu}\p{Ll})/gu, 'Monsieur '); // But not in "Edward M. Forster".
  text = text.replace(/\b(?:\p{Lu}\.){2,}/gu, (all) => all.slice(0, -1).replaceAll('.', ' ')).replace(/\b([ap])\.m\b\.?/gi, '$1m');
  text = numbersInWords(text).replaceAll('%', ' per cent').replace(/ ?°(?: ?([CF])\b)?/g, (_, scale?: string) => ` degrees${scale ? (scale === 'C' ? ' Celsius' : ' Fahrenheit') : ''}`);
  // A full stop inside a sentence would make the voice stop there.
  return text.replace(/(?<![\p{L}.])(\p{L}{2,}|e\.g|i\.e)\.(?= (\S))/gu, (all, word: string, next: string) =>
    word in SHORT ? SHORT[word] || all : /\p{Ll}/u.test(next) ? word : all,
  );
}

/** A Roman numeral's value, or 0 if it isn't one. */
function number(numeral: string): number {
  if (!/^(?:XC|XL|L?X{0,3}|C{1,3}(?:XC|XL|L?X{0,3}))(?:IX|IV|V?I{0,3})$/.test(numeral) || !numeral) return 0;
  const worth: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };
  return [...numeral].reduce((sum, c, i) => sum + (worth[c] < (worth[numeral[i + 1]] ?? 0) ? -worth[c] : worth[c]), 0);
}
