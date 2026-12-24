import { detailLabels } from '../lib/content.js';
import { company } from '../lib/site.js';

/** One company detail, or a visible "To be added" mark while the client has not supplied it. */
export default function Detail({ name }) {
  if (!(name in company)) throw new Error(`Unknown placeholder {{${name}}}`);
  const value = company[name];
  if (!value) return <mark>To be added: {detailLabels[name] ?? name}</mark>;
  return /email$/i.test(name) ? <a href={`mailto:${value}`}>{value}</a> : value;
}
