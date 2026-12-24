import { useEffect, useRef } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import Header from './components/Header.jsx';
import Footer from './components/Footer.jsx';
import Home from './pages/Home.jsx';
import Faqs from './pages/Faqs.jsx';
import Contact from './pages/Contact.jsx';
import DocumentPage from './pages/DocumentPage.jsx';
import NotFound from './pages/NotFound.jsx';
import { documents } from './lib/content.js';
import { cleanPath, notFoundMeta, pageMeta } from './lib/site.js';

/** Page title, scroll position and keyboard focus after a link is followed. */
function usePageChange(mainRef) {
  const { pathname, hash, key } = useLocation();
  const shownPath = useRef(null);
  useEffect(() => {
    const path = cleanPath(pathname);
    const meta = pageMeta[path] ?? notFoundMeta;
    document.title = meta.title;
    document.querySelector('meta[name="description"]').content = meta.description;

    const newPage = shownPath.current !== null && shownPath.current !== path;
    shownPath.current = path;
    if (newPage) mainRef.current.focus({ preventScroll: true });
    const target = hash && document.getElementById(decodeURIComponent(hash.slice(1)));
    if (target) target.scrollIntoView({ behavior: newPage ? 'instant' : 'auto' });
    else if (newPage) window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname, hash, key, mainRef]);
}

export default function App() {
  const mainRef = useRef(null);
  usePageChange(mainRef);
  return <>
    <a className="skip" href="#main">Skip to content</a>
    <Header />
    <main id="main" ref={mainRef} tabIndex={-1}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/faqs" element={<Faqs />} />
        <Route path="/contact" element={<Contact />} />
        {documents.map(page => <Route key={page.path} path={page.path} element={<DocumentPage key={page.path} page={page} />} />)}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </main>
    <Footer />
  </>;
}
