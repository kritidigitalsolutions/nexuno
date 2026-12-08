const fs = require('node:fs');
const path = require('node:path');
const postcss = require('postcss');

const src = path.resolve(__dirname, '../src');
const themePath = path.join(src, 'shared/styles/theme.css');
const problems = [];
const withoutComments = source => source.replace(/\/\*[\s\S]*?\*\//g, '');
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const child = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(child) : child.endsWith('.css') ? [child] : [];
  });
}

// Ignore URL fragments and SVG data URLs; artwork is not a UI color token.
const rawColor = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\s*\(/gi;
for (const file of walk(src)) {
  try { postcss.parse(fs.readFileSync(file, 'utf8'), { from: file }); }
  catch (error) { problems.push(path.relative(src, file) + ': ' + error.reason); }
  if (file === themePath) continue;
  const body = withoutComments(fs.readFileSync(file, 'utf8')).replace(/url\([^)]*\)/gi, '');
  const values = body.match(rawColor);
  if (values) problems.push(path.relative(src, file) + ': move raw colors into theme.css (' + [...new Set(values)].join(', ') + ')');
}

const theme = withoutComments(fs.readFileSync(themePath, 'utf8'));
function vars(block) {
  return Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, key, value]) => [key, value.trim()]));
}
function luminance(color) {
  if (!/^#[a-f\d]{3}(?:[a-f\d]{3})?$/i.test(color || '')) throw new Error('Contrast tokens must resolve to opaque hex: ' + color);
  const hex = color.length === 4 ? color.slice(1).split('').map(x => x + x).join('') : color.slice(1);
  const [r, g, b] = hex.match(/../g).map(x => {
    const n = parseInt(x, 16) / 255;
    return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4;
  });
  return r * .2126 + g * .7152 + b * .0722;
}
const blocks = {
  light: /:root, :root\[data-theme='light'\]\s*\{([^}]+)\}/,
  dark: /:root:not\(\[data-theme='light'\]\)\s*\{([^}]+)\}/,
};
const pairs = [
  ['--text', '--background'], ['--text', '--surface'], ['--muted', '--surface'], ['--muted', '--background'],
  ['--brand-button-text', '--brand-solid'], ['--brand-button-text', '--brand-solid-hover'], ['--accent-text', '--surface'], ['--accent-text', '--nav-selected'], ['--green', '--success-fill'],
  ['--amber', '--warning-fill'], ['--danger-text', '--danger-fill'],
  ...["active","inactive","warning","violet","orange","sky","mint","rose","neutral"].map(tone => ['--badge-' + tone + '-ink', '--badge-' + tone + '-fill']),
];
const shared = vars(theme.match(/:root\s*\{([^}]+)\}/)?.[1] || '');
for (const [mode, expression] of Object.entries(blocks)) {
  const block = theme.match(expression)?.[1];
  if (!block) { problems.push(mode + ': missing theme block'); continue; }
  const palette = { ...shared, ...vars(block) };
  function resolve(name) {
    const token = palette[name];
    return token?.startsWith('var(') ? resolve(token.slice(4, -1)) : token;
  }
  for (const [text, background] of pairs) {
    try {
      const values = [luminance(resolve(text)), luminance(resolve(background))].sort((a, b) => b - a);
      const ratio = (values[0] + .05) / (values[1] + .05);
      if (ratio < 4.5) problems.push(mode + ': ' + text + ' on ' + background + ' is ' + ratio.toFixed(2) + ':1; expected 4.5:1.');
    } catch (error) {
      problems.push(mode + ': ' + error.message);
    }
  }
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
} else {
  console.log('Design check passed: CSS uses shared colors and both themes meet the checked contrast pairs.');
}
