import { Link } from 'react-router';
import { company, legalNav, links, mainNav, socialLinks } from '../lib/site.js';
import Wordmark from './Wordmark.jsx';

const LinkGroup = ({ title, items }) => <nav aria-label={title}>
  <strong>{title}</strong>
  {items.map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}
</nav>;

export default function Footer() {
  return <footer className="foot band">
    <div className="foot-brand"><Wordmark height={30} /><p>{company.summary}</p></div>
    <LinkGroup title="Explore" items={mainNav.slice(1)} />
    <LinkGroup title="Legal" items={legalNav} />
    <div className="foot-contact">
      <strong>Support</strong>
      <a href={`mailto:${company.email}`}>{company.email}</a>
      {socialLinks.map(([key, label]) => <a key={key} href={links[key]}>{label}</a>)}
    </div>
    <p className="copy">© <span suppressHydrationWarning>{new Date().getFullYear()}</span> {company.legalName}. All rights reserved.</p>
  </footer>;
}
