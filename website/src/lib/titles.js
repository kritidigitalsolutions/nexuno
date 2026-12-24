import catalog from '../../content/titles.json';

const files = import.meta.glob('../assets/titles/*.webp', { eager: true, query: '?url', import: 'default' });
const picture = (id, kind) => files[`../assets/titles/${id}-${kind}.webp`];

const titles = new Map(catalog.titles.map(title => [title.id, {
  ...title,
  facts: [title.type, title.genre, title.language, title.length],
  poster: picture(title.id, 'poster'), // 480 x 720
  thumb: picture(title.id, 'thumb'), // 640 x 360
  banner: picture(title.id, 'banner'), // 1920 x 860, featured titles only
  tall: picture(title.id, 'tall'), // 800 x 1100, the banner on phones
  logo: picture(title.id, 'logo'), // the title's lettering, transparent
}]));
function pick(ids) {
  return ids.map(id => {
    if (!titles.has(id)) throw new Error(`content/titles.json has no title "${id}"`);
    return titles.get(id);
  });
}

const heroFiles = import.meta.glob('../assets/hero/*.webp', { eager: true, query: '?url', import: 'default' });
/** Posters inside and behind the X at the top of the home page. */
export const heroPosters = catalog.heroPosters.items.map(poster => ({
  ...poster,
  card: heroFiles[`../assets/hero/${poster.id}-card.webp`], // 400 x 600
  art: heroFiles[`../assets/hero/${poster.id}-art.webp`], // the top of the poster, for a stroke of the X
}));

/** True while the site shows invented sample titles instead of the real catalogue. */
export const samples = catalog.samples;
export const featured = pick(catalog.featured);
export const rows = catalog.rows.map(({ ids, ...row }) => ({ ...row, items: pick(ids) }));
