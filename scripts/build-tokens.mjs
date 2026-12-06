// Writes src/styles/tokens.css from design/tokens.json, the token file of the
// Library design system. Run `npm run tokens` after changing design/tokens.json.
import { readFileSync, writeFileSync } from 'node:fs';

const tokens = JSON.parse(readFileSync(new URL('../design/tokens.json', import.meta.url), 'utf8'));
const colors = tokens.color.tokens;
const [light, dark] = tokens.color.themes.map((t) => t.id);

const css = (value) => (typeof value === 'string' && /^\{.+\}$/.test(value) ? `var(--${value.slice(1, -1)})` : value);
const themed = (t, theme) => (typeof t.value === 'string' ? t.value : (t.value[theme] ?? t.value[light]));
const decl = (name, value) => `  --${name}: ${css(value)};`;

const fixed = colors.filter((t) => typeof t.value === 'string');
const varying = colors.filter((t) => typeof t.value !== 'string');
const shadows = tokens.shadow.tokens;
const others = ['spacing', 'radius', 'size', 'duration', 'easing', 'opacity'].flatMap((f) => tokens[f].tokens);

const darkBlock = [
  ...varying.map((t) => decl(t.name, themed(t, dark))),
  ...shadows.map((t) => decl(t.name, themed(t, dark))),
  '  color-scheme: dark;',
].join('\n');

const faces = tokens.type.fonts.map((f) => {
  const file = f.file.replace(/^fonts\//, '');
  return `@font-face {
  font-family: '${f.family}';
  src: url('../assets/fonts/${file}') format('woff2');
  font-weight: ${f.weight};
  font-style: ${f.style ?? 'normal'};
  font-display: swap;
  unicode-range: ${f.unicodeRange};
}`;
});

const out = `/* Library — generated from design/tokens.json by scripts/build-tokens.mjs. Don't edit by hand. */

${faces.join('\n\n')}

:root {
${fixed.map((t) => decl(t.name, t.value)).join('\n')}
${varying.map((t) => decl(t.name, themed(t, light))).join('\n')}
${shadows.map((t) => decl(t.name, themed(t, light))).join('\n')}
${others.map((t) => decl(t.name, t.value)).join('\n')}
${Object.entries(tokens.type.families).map(([k, v]) => `  --font-${k}: ${v};`).join('\n')}
  color-scheme: light;
}

/* The phone's setting decides, unless Settings → Appearance picked one. */
@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) {
${darkBlock.replace(/^/gm, '  ')}
  }
}

:root[data-theme='dark'] {
${darkBlock}
}
`;
writeFileSync(new URL('../src/styles/tokens.css', import.meta.url), out);
console.log(`tokens.css: ${colors.length} colours, ${shadows.length} shadows, ${others.length} others, ${faces.length} faces`);
