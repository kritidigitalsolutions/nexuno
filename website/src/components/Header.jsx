import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { cleanPath, mainNav } from '../lib/site.js';
import Wordmark from './Wordmark.jsx';

export default function Header() {
  const path = cleanPath(useLocation().pathname);
  const [open, setOpen] = useState(false);
  const menuButton = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = event => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      menuButton.current.focus();
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [open]);

  return <header className="top band">
    <Link className="brand" to="/" onClick={() => setOpen(false)}><Wordmark height={26} /></Link>
    <button ref={menuButton} className="menu" type="button" aria-expanded={open} aria-controls="nav" onClick={() => setOpen(value => !value)}>Menu</button>
    <nav id="nav" aria-label="Main" className={open ? 'open' : undefined}>
      {mainNav.map(([to, label]) => <Link key={to} to={to} aria-current={to === path ? 'page' : undefined} onClick={() => setOpen(false)}>{label}</Link>)}
    </nav>
  </header>;
}
