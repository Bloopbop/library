export const DEFAULT_TEXT_SIZE = 18;

/**
 * Styles for a book's pages: the ones the book may override, then the ones it may not.
 * A page can't see the app's tokens, so their current values are written in.
 */
export function bookStyles(textSize = DEFAULT_TEXT_SIZE): [string, string] {
  const tokens = getComputedStyle(document.documentElement);
  const token = (name: string) => tokens.getPropertyValue(`--${name}`).trim();
  return [
    `p, li, dd { hyphens: auto; }`,
    `
    html { --theme-bg-color: ${token('bg')}; font-size: ${textSize}px !important; }
    html, body { background-color: ${token('bg')} !important; color: ${token('ink')} !important; }
    /* A book's own colours assume white paper; the words must stay readable in both themes. */
    body * { background-color: transparent !important; color: inherit !important; }
    a:any-link { color: ${token('ink-accent')} !important; }
    /* Line drawings are often see-through, and black. */
    img:not([data-of]) { background-color: ${token('blush-50')} !important; }
    ::selection { background-color: ${token('accent')}; color: ${token('on-accent')}; }
    p, li, blockquote, dd { line-height: 1.5 !important; }
    pre { white-space: pre-wrap !important; }
    `,
  ];
}
