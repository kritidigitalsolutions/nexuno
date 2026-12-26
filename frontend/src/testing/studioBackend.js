import { randomUUID } from 'crypto';
import { act, render, screen } from '@testing-library/react';
import App from 'app/App';

export const admin = { id: 'a1', name: 'Studio Owner', email: 'owner@nexuno.test', role: 'super_admin' };
export const password = 'right-password';

const link = (url, format) => ({ kind: 'url', url, ...(format && { format }) });
const seen = { createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-14T10:00:00.000Z' };
const title = values => ({
  etag: '"v1"', language: 'Hindi', synopsis: 'A short synopsis.', releaseDate: '2026-11-28', rating: 'U', runtime: 100, access: 'Subscription',
  categoryId: '', priority: null, assets: {}, episodes: [], subtitles: [], ...seen, ...values,
});

/** One small record of everything, in the shape the backend answers with. */
const sampleRecords = () => ({
  titles: [
    title({ id: 't1', name: 'River Song', type: 'Film', genre: 'Drama', status: 'Published', categoryId: 'c1', date: '2026-12-14', cast: 'Asha Rao',
      assets: { main: link('https://cdn.test/river.mp4', 'file'), poster: link('https://cdn.test/river-poster.webp'), thumbnail: link('https://cdn.test/river.webp') } }),
    title({ id: 't2', name: 'Harbour Lights', type: 'Series', genre: 'Thriller', language: 'English', status: 'Scheduled', categoryId: 'c2', date: '2026-12-10', priority: 1 }),
    title({ id: 't3', name: 'Short Rain', type: 'Short', genre: 'Nature', language: 'Marathi', status: 'Draft', access: 'Free', date: '2026-12-01' }),
  ],
  categories: [
    { id: 'c1', name: 'Movies', slug: 'movies', order: 1, state: 'Visible', description: '', curatedTitleIds: [], ...seen },
    { id: 'c2', name: 'Web Series', slug: 'web-series', order: 2, state: 'Visible', description: '', curatedTitleIds: [], ...seen },
    { id: 'c3', name: 'Kids Corner', slug: 'kids-corner', order: 3, state: 'Hidden', description: '', curatedTitleIds: [], ...seen },
  ],
  plans: [
    { id: 'p1', name: 'Basic', amount: 199, cycle: 'Monthly', durationDays: 30, quality: '720p', screens: 1, devices: 1, maxProfiles: null, downloads: false, kids: true,
      recommended: false, description: 'One screen.', features: ['Ad-free'], icon: '', accentColor: '', sortOrder: 1, state: 'Active', activeSubscribers: 2, totalSubscribers: 5, ...seen },
  ],
  pages: [
    { id: 'terms', slug: 'terms', kind: 'terms', group: 'legal', name: 'Terms & Conditions', state: 'Published', version: '1', effectiveDate: '1 Dec 2026', contactEmail: '',
      intro: '', items: [{ title: 'Use', text: 'Be kind.' }], footer: '', order: 0, ...seen },
    { id: 'privacy', slug: 'privacy', kind: 'page', group: 'legal', name: 'Privacy Policy', body: '', state: 'Draft', order: 1, ...seen },
    { id: 'about', slug: 'about', kind: 'page', group: 'info', name: 'About Nexuno', body: 'We stream films.', state: 'Published', order: 1, ...seen },
  ],
  faqs: [{ id: 'f1', name: 'How do I pay?', answer: 'With UPI.', type: 'Billing', state: 'Published', order: 1, ...seen }],
  'support-tickets': [{ id: 's1', name: 'Video stops', email: 'asha@viewer.test', type: 'Playback', state: 'Open', message: 'It stops at 10 minutes.', reply: '', viewer: null, ...seen }],
  'ad-units': [],
  avatars: [],
  banners: [],
  notifications: [],
  subscriptions: [],
  users: [],
  company: { name: 'Nexuno', legalName: 'Nexuno Pvt Ltd', email: 'help@nexuno.test', phone: '', website: '', address: '', summary: 'Films and shows.' },
  settings: {
    playback: { videoQuality: 'Auto', audioLanguage: 'Hindi', subtitleLanguage: 'Off', autoplayNextEpisode: true },
    notifications: { all: true }, language: { appLanguage: 'English', contentLanguages: ['Hindi'] }, parental: { enabled: false, allowedRating: 'A' }, theme: 'dark',
  },
  activity: [
    { id: 'e1', type: 'New user', title: 'Account created', message: 'Asha Rao joined.', at: '2026-12-14T09:00:00.000Z', accountName: 'Asha Rao', email: 'asha@viewer.test', mobile: '', read: false },
    { id: 'e2', type: 'Payment failed', title: 'Payment failed', message: 'Basic was not paid.', at: '2026-12-13T09:00:00.000Z', accountName: 'Rohan Das', email: 'rohan@viewer.test', mobile: '',
      plan: 'Basic', amount: 199, reference: 'pay_103', read: true },
  ],
  report: {
    activeSubscribers: 71, testPayments: 0,
    watch: { total: 14.5, points: [{ label: '13 Dec', value: 4.5 }, { label: '14 Dec', value: 10 }] },
    signups: { total: 3, points: [{ label: '13 Dec', value: 1 }, { label: '14 Dec', value: 2 }] },
    revenue: { total: 748, points: [{ label: '13 Dec', value: 0 }, { label: '14 Dec', value: 748 }] },
  },
});
const lists = ['titles', 'categories', 'plans', 'pages', 'faqs', 'support-tickets', 'ad-units', 'avatars', 'banners', 'notifications', 'subscriptions', 'users'];

/** What a handler of `backend.on` throws to refuse the call. */
export const refusal = (status, message, code) => Object.assign(new Error(message), { status, code });

/** The parts of `Headers` the panel uses; jsdom has none. */
class SimpleHeaders {
  constructor(values = {}) { this.values = new Map(Object.entries(values).map(([key, value]) => [key.toLowerCase(), value])); }
  set(key, value) { this.values.set(key.toLowerCase(), value); }
  get(key) { return this.values.get(key.toLowerCase()) ?? null; }
}

function createBackend(records) {
  const data = { ...sampleRecords(), ...records };
  const handlers = new Map();
  let created = 0;

  function resource(method, [name, id], body, headers) {
    const list = data[name];
    if (method === 'GET' && !id) return list;
    if (method === 'POST' && !id) {
      const record = { id: `new-${created += 1}`, ...seen, ...(name === 'titles' && { etag: '"v1"', date: '2026-12-15' }), ...body };
      data[name] = [...list, record];
      return record;
    }
    const record = list.find(item => item.id === decodeURIComponent(id));
    if (!record) throw refusal(404, 'This record was not found.', 'NOT_FOUND');
    if (record.etag && method !== 'GET' && headers.get('If-Match') !== record.etag) throw refusal(412, 'Changed meanwhile.', 'CONFLICT');
    if (method === 'GET') return record;
    if (method === 'DELETE') { data[name] = list.filter(item => item !== record); return { id: record.id }; }
    const changed = { ...record, ...body, ...(record.etag && { etag: `"v${Number(record.etag.slice(2, -1)) + 1}"` }) };
    data[name] = list.map(item => item === record ? changed : item);
    return changed;
  }

  function answer(method, path, query, body, headers) {
    const [name, id, action] = path.replace('/admin/', '').split('/');
    if (path === '/admin/auth/login') {
      backend.signedIn = body.email === backend.admin.email && body.password === password;
      if (!backend.signedIn) throw refusal(401, 'The email or password is wrong.', 'INVALID_CREDENTIALS');
      return { token: 'secret-token', admin: backend.admin };
    }
    if (path === '/admin/auth/logout') { backend.signedIn = false; return undefined; }
    if (!backend.signedIn) throw refusal(401, 'Sign in to continue.', 'ADMIN_AUTH_REQUIRED');
    if (path === '/admin/auth/me') return backend.admin;
    if (path === '/admin/auth/credentials') {
      if (body.currentPassword !== password) throw refusal(401, 'The current password is incorrect.', 'INVALID_CURRENT_PASSWORD');
      backend.admin = { ...backend.admin, name: body.name, email: body.email };
      return { admin: backend.admin, passwordChanged: Boolean(body.newPassword) };
    }
    if (path === '/admin/uploads') return { kind: 'url', url: `http://localhost:8080/api/media/uploads/${query.get('type')}/${query.get('name')}`, format: 'file' };
    if (path === '/admin/analytics') return data.report;
    if (path === '/admin/push/status') return { configured: true };
    if (path === '/admin/users') return { items: data.users, total: data.users.length };
    if (path === '/admin/categories/order') {
      data.categories = body.categoryIds.map((key, index) => ({ ...data.categories.find(category => category.id === key), order: index + 1 }));
      return data.categories;
    }
    if (name === 'activity') {
      if (method === 'POST') data.activity = data.activity.map(item => !body.ids || body.ids.includes(item.id) ? { ...item, read: true } : item);
      if (method === 'DELETE') data.activity = id ? data.activity.filter(item => item.id !== id) : [];
      return { items: data.activity, total: data.activity.length, unreadCount: data.activity.filter(item => !item.read).length };
    }
    if (name === 'company' || name === 'settings') {
      if (method === 'PUT') data[name] = { ...data[name], ...body };
      return data[name];
    }
    if (lists.includes(name) && !action) return resource(method, [name, id], body, headers);
    throw refusal(404, `No test answer for ${method} ${path}.`, 'NOT_FOUND');
  }

  const backend = {
    admin, data, signedIn: true, down: false,
    /** Every call so far: { method, path, query, body, headers, credentials }. */
    calls: [],
    call: (method, path) => backend.calls.filter(item => item.method === method && item.path === path).pop(),
    /** Answers `route` ("PATCH /admin/titles/t1") with `handler(body)` from now on; without a handler, as usual again. */
    on(route, handler) { if (handler) handlers.set(route, handler); else handlers.delete(route); },
    async fetch(url, { method = 'GET', headers = new SimpleHeaders(), body, credentials } = {}) {
      if (backend.down) throw new TypeError('Failed to fetch');
      const { pathname, searchParams } = new URL(url);
      const path = pathname.replace(/^\/api/, '');
      const values = typeof body === 'string' ? JSON.parse(body) : body;
      backend.calls.push({ method, path, query: searchParams, body: values, headers, credentials });
      const reply = (status, answered) => ({ ok: status < 300, status, json: async () => JSON.parse(JSON.stringify(answered)) });
      try {
        const handler = handlers.get(`${method} ${path}`);
        return reply(200, { success: true, data: await (handler ? handler(values) : answer(method, path, searchParams, values, headers)) });
      } catch (issue) {
        if (!issue.status) throw issue;
        return reply(issue.status, { success: false, message: issue.message, code: issue.code });
      }
    },
  };
  return backend;
}

/**
 * An in-memory stand-in for the Nexuno backend, new before each test of the file. The admin is signed
 * in unless a test says otherwise. `records` returns the lists that differ from the samples.
 */
export function backendForEachTest(records = () => ({})) {
  const backend = {};
  const original = { fetch: global.fetch, Headers: global.Headers };
  beforeEach(() => {
    global.crypto ??= {};
    global.crypto.randomUUID ??= randomUUID;
    URL.createObjectURL ??= () => 'blob:http://localhost/preview';
    URL.revokeObjectURL ??= () => {};
    const fresh = createBackend(records());
    // `backend` stays the same object for the test file; its getters follow the current test.
    for (const key of Object.keys(fresh)) {
      Object.defineProperty(backend, key, { configurable: true, get: () => fresh[key], set: value => { fresh[key] = value; } });
    }
    global.fetch = fresh.fetch;
    global.Headers = SimpleHeaders;
  });
  afterEach(() => {
    Object.assign(global, original);
    window.history.replaceState(null, '', '/');
    localStorage.clear();
    delete document.documentElement.dataset.theme;
  });
  return backend;
}

/** Lets calls that a test does not wait for finish before it ends. */
export const settle = () => act(() => new Promise(resolve => { setTimeout(resolve); }));

/** Opens the panel at `path` as the signed-in admin, once its workspace is there. */
export async function openPanel(path = '/') {
  window.history.replaceState(null, '', path);
  const view = render(<App />);
  await screen.findByRole('navigation', { name: 'Workspace' });
  return view;
}
