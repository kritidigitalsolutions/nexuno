// Writes one HTML file per page into dist/, so every address works on any static host and its text
// can be read without JavaScript.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { company, notFoundMeta, pageMeta, render } from '../.ssr/entry-server.js';

const dist = new URL('../dist/', import.meta.url);
const template = readFileSync(new URL('index.html', dist), 'utf8');
const esc = text => text.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const shareImage = company.website ? `\n    <meta property="og:image" content="${esc(company.website.replace(/\/+$/, ''))}/nexuno-icon-512.png" />` : '';

function put(from, to, html) {
  if (!html.includes(from)) throw new Error(`index.html no longer contains ${from}`);
  return html.replace(from, () => to);
}
function pageHtml(path, { title, description }) {
  let html = put('<title>Nexuno</title>', `<title>${esc(title)}</title>\n    <meta property="og:title" content="${esc(title)}" />\n    <meta property="og:description" content="${esc(description)}" />${shareImage}`, template);
  html = put('<meta name="description" content="" />', `<meta name="description" content="${esc(description)}" />`, html);
  return put('<div id="root"></div>', `<div id="root" data-path="${path}">${render(path)}</div>`, html);
}

for (const [path, meta] of Object.entries(pageMeta)) {
  const folder = new URL(`.${path === '/' ? '' : path}/`, dist);
  mkdirSync(folder, { recursive: true });
  writeFileSync(new URL('index.html', folder), pageHtml(path, meta));
}
writeFileSync(new URL('404.html', dist), pageHtml('/404', notFoundMeta));
rmSync(new URL('../.ssr/', import.meta.url), { recursive: true });
console.log(`Wrote ${Object.keys(pageMeta).length} pages and 404.html to dist/.`);
