import { Link } from 'react-router';
import { brandLine, company, footerNav, links, socialLinks } from '../lib/site.js';
import Wordmark from './Wordmark.jsx';

const LinkGroup = ({ title, items }) => <nav aria-label={title}>
  <strong>{title}</strong>
  {items.map(([to, label]) => <Link key={label} to={to}>{label}</Link>)}
</nav>;

export default function Footer() {
  return <footer className="foot band">
    <div className="foot-brand">
      <Wordmark height={30} />
      <p><b>Next Universal Network</b>{brandLine}</p>
      <a href={`mailto:${company.email}`}>{company.email}</a>
      {socialLinks.map(([key, label]) => <a key={key} href={links[key]}>{label}</a>)}
    </div>
    {footerNav.map(([title, items]) => <LinkGroup key={title} title={title} items={items} />)}
    <div className="copy">
      <p>NEXUNO™ is a registered trademark of {company.legalName}, which owns and operates this service. NEXUNO is a protected brand. Its registered trademark and associated intellectual property rights are reserved to their respective lawful owner. Unauthorised use, reproduction, imitation or commercial exploitation is prohibited. All other trademarks, content and associated intellectual property belong to their respective owners.</p>
      <p>© <span suppressHydrationWarning>{new Date().getFullYear()}</span> {company.legalName}. All rights reserved. India | International</p>
    </div>
  </footer>;
}
