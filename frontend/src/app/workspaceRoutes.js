import { navigation } from './navigation';
import { pushRecordsPath } from 'features/management/pages/notificationRoutes';

export const workspacePages = [...navigation.flatMap(group => group.pages), ['Appearance', 'settings']];
const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const paths = new Map(workspacePages.map(([name]) => [name, name === 'Overview' ? '/' : '/' + slug(name)]));
const names = new Map([...paths].map(([name, path]) => [path, name]));
names.set('/overview', 'Overview');
names.set('/subscriber-plans', 'Subscriptions');

export const workspacePagePath = name => paths.get(name) || '/';

const aliases = {
  'Overview': 'dashboard home',
  'Analytics': 'reports statistics metrics graphs',
  'Content Library': 'catalog movies films series titles',
  'Upload content': 'add new video movie import',
  'Subscriptions': 'pricing subscriptions membership plans subscriber plans',
  'Notifications': 'admin activity account signup sign-in subscription alerts',
  'Push Notifications': 'mobile push alerts',
  'Legal Policies': 'privacy terms legal',
  'Google AdMob': 'ads advertising monetization',
  'Profile': 'account admin sign in credentials',
  'Appearance': 'theme light dark',
};

function searchable(value) { return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }

export function searchWorkspacePages(value) {
  const query = searchable(value);
  const terms = query.split(' ').filter(Boolean);
  if (!terms.length) return workspacePages;
  return workspacePages.map((entry, index) => {
    const label = searchable(entry[0]);
    const termsInLabel = terms.every(term => label.includes(term));
    const allFields = label + ' ' + (aliases[entry[0]] || '');
    const score = label === query ? 4 : label.startsWith(query) ? 3 : termsInLabel ? 2 : terms.every(term => allFields.includes(term)) ? 1 : 0;
    return { entry, index, score };
  }).filter(result => result.score)
    .sort((a, b) => b.score - a.score || a.index - b.index).map(result => result.entry);
}

export const catalogDefaults = { q: '', status: 'All statuses', type: 'All types', category: 'All categories' };

export function catalogPath(filters = {}) {
  const parameters = new URLSearchParams();
  for (const [key, defaultValue] of Object.entries(catalogDefaults)) {
    if (filters[key] && filters[key] !== defaultValue) parameters.set(key, filters[key]);
  }
  const query = parameters.toString();
  return workspacePagePath('Content Library') + (query ? '?' + query : '');
}

export function catalogEditorPath(titleId, section) {
  const base = titleId == null ? workspacePagePath('Upload content') : '/content-library/' + encodeURIComponent(titleId) + '/edit';
  return base + (section ? '?' + new URLSearchParams({ section }).toString() : '');
}

export function readWorkspaceRoute(href) {
  const [rawPath, query = ''] = href.split('?');
  const path = rawPath.replace(/\/+$/, '') || '/';
  const parameters = new URLSearchParams(query);
  const page = names.get(path);
  const section = parameters.get('section') || undefined;
  if (page === 'Upload content') return { page, path, editor: { section } };
  if (page === 'Content Library') return { page, path, filters: Object.fromEntries(
    Object.entries(catalogDefaults).map(([key, fallback]) => [key, parameters.get(key) || fallback])
  ) };
  if (page) return { page, path };
  if (path === pushRecordsPath) return { page: 'Push Notifications', path };
  const editMatch = /^\/content-library\/([^/]+)\/edit$/.exec(path);
  if (editMatch) {
    try { return { page: 'Content Library', path, editor: { id: decodeURIComponent(editMatch[1]), section } }; }
    catch { return { page: 'Page not found', path }; }
  }
  return { page: 'Page not found', path };
}
