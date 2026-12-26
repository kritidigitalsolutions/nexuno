import { detailLabels, detailValue } from '../lib/content.js';
import { company } from '../lib/site.js';

/** One company detail, or a visible "To be added" mark while the client has not supplied it. */
export default function Detail({ name }) {
  const value = detailValue(company, name);
  if (!value) return <mark>To be added: {detailLabels[name] ?? name}</mark>;
  if (/email$/i.test(name)) return <a href={`mailto:${value}`}>{value}</a>;
  return name === 'website' ? <a href={value}>{value.replace(/^https?:\/\//, '')}</a> : value;
}
