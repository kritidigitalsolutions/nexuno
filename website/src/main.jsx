import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import App from './App.jsx';
import { cleanPath } from './lib/site.js';
import './styles.css';

const root = document.getElementById('root');
const app = <StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>;

// Built pages already contain their HTML. A host that answers every address with the home page
// sends the wrong HTML for other pages, so those are drawn from scratch.
if (root.dataset.path === cleanPath(window.location.pathname)) hydrateRoot(root, app);
else {
  root.replaceChildren();
  createRoot(root).render(app);
}
