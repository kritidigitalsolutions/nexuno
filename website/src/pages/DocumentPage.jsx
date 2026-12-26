import Detail from '../components/Detail.jsx';
import RichText from '../components/RichText.jsx';
import { parseBlocks, slug } from '../lib/content.js';
import site, { company } from '../lib/site.js';

const sources = import.meta.glob('../../content/*.md', { query: '?raw', import: 'default', eager: true });

/** About us, Originals and the policy pages, written in content/*.md. */
export default function DocumentPage({ page }) {
  const source = sources[`../../content/${page.file}.md`];
  const headings = parseBlocks(source).filter(block => block.type === 'heading');
  return <>
    <div className="band title">
      <h1>{page.title}</h1>
      {page.dated && <p>In effect from <Detail name="effectiveDate" />{page.showUpdated && <>. Last updated <Detail name="lastUpdated" /></>}</p>}
    </div>
    <div className="band document">
      {headings.length > 1 && <nav aria-label="On this page">{headings.map(({ text }) => <a key={text} href={`#${slug(text)}`}>{text}</a>)}</nav>}
      <article>
        {page.policy && !site.policiesApproved && <p className="draft">Draft for review. {company.legalName} has not approved this page yet.</p>}
        <RichText source={source} />
      </article>
    </div>
  </>;
}
