import { Link } from 'react-router';
import { parseBlocks, slug } from '../lib/content.js';
import Detail from './Detail.jsx';

/** **bold**, [link](/path) and {{companyDetail}} inside a line of text. */
export function Inline({ text }) {
  return text.split(/(\*\*.+?\*\*|\[.+?\]\(.+?\)|\{\{\w+\}\})/).map((part, index) => {
    if (part.startsWith('**')) return <strong key={index}><Inline text={part.slice(2, -2)} /></strong>;
    if (part.startsWith('{{')) return <Detail key={index} name={part.slice(2, -2)} />;
    const link = part.match(/^\[(.+)\]\((.+)\)$/);
    return link ? <Link key={index} to={link[2]}>{link[1]}</Link> : part;
  });
}

export default function RichText({ source }) {
  return parseBlocks(source).map((block, index) => {
    if (block.type === 'heading') return <h2 key={index} id={slug(block.text)}>{block.text}</h2>;
    if (block.type === 'subheading') return <h3 key={index} id={slug(block.text)}>{block.text}</h3>;
    if (block.type === 'steps') return <ol key={index}>{block.items.map(item => <li key={item}><Inline text={item} /></li>)}</ol>;
    if (block.type === 'list') return <ul key={index}>{block.items.map(item => <li key={item}><Inline text={item} /></li>)}</ul>;
    if (block.type === 'table') return <dl key={index}>{block.rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd><Inline text={value} /></dd></div>)}</dl>;
    return <p key={index}><Inline text={block.text} /></p>;
  });
}
