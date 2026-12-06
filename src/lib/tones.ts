// Spine tones and sizes, as the Library design system's Spine guidelines set them.
// The vault's spine_color picks a family of palette shades; the slug picks the shade,
// so a shelf of mostly one genre still reads as many books.

const FAMILIES: Record<string, [family: string, shades: number]> = {
  '#1d9e75': ['spec', 4],
  '#534ab7': ['lit', 4],
  '#ba7517': ['essay', 2],
  '#d85a30': ['hist', 2],
  '#d4537e': ['weird', 3],
  '#888780': ['other', 2],
};

/** FNV-1a: small, stable across devices and releases. */
export function hash(text: string): number {
  let h = 2166136261;
  for (const c of text) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** The token name of a book's tone, such as "spine-spec-2". */
export function tone(slug: string, spineColor = ''): string {
  const [family, shades] = FAMILIES[spineColor.toLowerCase()] ?? ['other', 2];
  return `spine-${family}-${(hash(slug) % shades) + 1}`;
}

/** Inline style for a tone: the background and ink custom properties the components read. */
export function toneStyle(slug: string, spineColor = ''): string {
  const t = tone(slug, spineColor);
  return `--tone: var(--${t}); --tone-ink: var(--${t}-ink);`;
}

/** A spine's thickness follows its page count; its height varies by trim, and long books stand taller. */
export function spineSize(pages: number | null, slug: string, scale = 1): { w: number; h: number } {
  const p = pages && pages > 0 ? pages : 280;
  return {
    w: Math.round(Math.min(48, Math.max(28, 20 + Math.sqrt(p) * 1.1))),
    h: Math.round((168 + (hash(`${slug}h`) % 5) * 12 + (p > 500 ? 12 : 0)) * scale),
  };
}

/** The initial on a typographic cover, past a leading article. */
export function initial(title: string): string {
  return (title.replace(/^(the|a|an)\s+/i, '').trim()[0] ?? '').toUpperCase();
}

/** The name at the foot of a spine: the first author's surname ("Arkady & Boris Strugatsky": Strugatsky). */
export function surname(author: string): string {
  const parts = author.split(/ & | and |;|,/).map((p) => p.trim()).filter(Boolean);
  let words = (parts[0] ?? '').split(/\s+/).filter((w) => w && !/^(jr\.?|sr\.?|ii|iii)$/i.test(w));
  if (words.length === 1 && parts.length > 1) words = parts[parts.length - 1].split(/\s+/);
  return words.pop() ?? '';
}
