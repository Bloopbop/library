// Numbers in words. The voice often gets digits wrong: it reads 2,000,000 as "two thousand", and cuts 1815 short.

const SMALL = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const COINS: Record<string, [one: string, more: string]> = { '£': ['pound', 'pounds'], $: ['dollar', 'dollars'], '€': ['euro', 'euros'] };

/** A whole number below a trillion, as British English says it. */
export function inWords(n: number): string {
  if (n < 20) return SMALL[n];
  if (n < 100) return TENS[Math.floor(n / 10) - 2] + (n % 10 ? `-${SMALL[n % 10]}` : '');
  for (const [size, name] of [[1e9, 'billion'], [1e6, 'million'], [1000, 'thousand'], [100, 'hundred']] as const) {
    if (n < size) continue;
    const rest = n % size;
    return `${inWords(Math.floor(n / size))} ${name}${rest ? `${rest < 100 ? ' and' : ''} ${inWords(rest)}` : ''}`;
  }
  return String(n);
}

/** A year, or a number that looks like one: 1815 is "eighteen fifteen", and so is 1815 lamps. */
function year(n: number): string {
  const [first, last] = [Math.floor(n / 100), n % 100];
  if (n % 1000 < 10) return inWords(n); // 2005
  return `${inWords(first)} ${last === 0 ? 'hundred' : last < 10 ? `oh ${SMALL[last]}` : inWords(last)}`;
}

/** Writes the numbers in a text as words. Leaves 4th, 1920s, 10:15, 1/2 and long strings of digits, which the voice can read or nobody can. */
export function numbersInWords(text: string): string {
  return text.replace(
    /(?<![\p{L}\d.,:/])([£$€])?(\d{1,3}(?:,\d{3})+|\d{1,6})(?:\.(\d+))?(?![\d:/]|[.,]\d|\p{L})(?: (million|billion)\b)?/gu,
    (all: string, coin: string | undefined, whole: string, part: string | undefined, size: string | undefined, at: number) => {
      const n = Number(whole.replaceAll(',', ''));
      if (n >= 1e12 || (whole.length > 1 && whole.startsWith('0'))) return all;
      const clock = part?.length === 2 && !coin && /^ ?[ap]\.?m\b/i.test(text.slice(at + all.length));
      if (clock) return `${inWords(n)} ${part === '00' ? "o'clock" : Number(part) < 10 ? `oh ${SMALL[Number(part)]}` : inWords(Number(part))}`;
      const pence = coin && part?.length === 2 && !size;
      let words = /^[12]\d{3}$/.test(whole) && n > 1009 && n < 2100 && !part && !coin ? year(n) : inWords(n);
      if (part && !pence) words += ` point ${[...part].map((d) => SMALL[Number(d)]).join(' ')}`;
      if (size) words += ` ${size}`;
      if (coin) words += ` ${COINS[coin][n === 1 && !size && !part ? 0 : 1]}`;
      if (pence && Number(part)) words += ` ${inWords(Number(part))}`;
      return words;
    },
  );
}
