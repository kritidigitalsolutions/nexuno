import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router';
import App from './App.jsx';

export { notFoundMeta, pageMeta, company } from './lib/site.js';
export const render = path => renderToString(<StrictMode><StaticRouter location={path}><App /></StaticRouter></StrictMode>);
