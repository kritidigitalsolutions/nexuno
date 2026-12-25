import { fireEvent, render, screen, within } from '@testing-library/react';
import App, { Workspace } from './App';
import { request, requestFrom } from 'shared/api/client';
import { managementFixtures } from 'features/management/data/managementFixtures';
import { initialContent } from 'features/catalog/catalogModel';
import { deleteTitle, saveTitle } from 'features/catalog/catalogRepository';
import { loadReport } from 'features/reporting/reportingRepository';

afterEach(() => window.history.replaceState(null, '', '/'));

jest.mock('shared/api/client', () => {
  const request = jest.fn();
  return {
    isDemo: false, request,
    studioApiUrl: 'https://api.test/api',
    requestFrom: jest.fn(),
    ApiError: class extends Error {},
  };
});

beforeEach(() => {
  // Studio backend calls answer `{ success, data }`, like the Nexuno backend.
  requestFrom.mockImplementation(async (base, path, options) => {
    const data = await request(path, options);
    return data === undefined ? undefined : { success: true, data };
  });
  request.mockReset();
  request.mockImplementation(async (path, options) => {
    if (path === '/admin/titles') return [{ id: 'remote-title', name: 'Backend film', date: '2026-12-01', status: 'Draft' }];
    if (path === '/admin/categories') return managementFixtures.categories;
    if (path === '/admin/console') return managementFixtures;
    if (path === '/admin/profile') return { name: 'Backend Admin', email: '', title: '' };
    if (path === '/admin/analytics?days=30') return { labels: ['Nov 30'], values: [14], subscribers: '71', hours: '14K', revenue: '₹123' };
    if (path === '/admin/titles/remote-title') return { ...options.body, name: 'Server saved film' };
    if (path === '/admin/categories/movies') return { ...options.body, name: 'Server saved category' };
    throw new Error(`Unexpected test request ${path}`);
  });
});

test('renders HTTP data and uses feature repositories for title and category saves', async () => {
  render(<Workspace />);
  expect(await screen.findByText('Backend film')).toBeInTheDocument();
  expect(await within(await screen.findByRole('region', { name: 'Viewing activity' })).findByText('14K hours')).toBeInTheDocument();
  expect(screen.queryByText('Demo workspace')).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Edit Backend film' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  expect(await screen.findByText('Server saved film')).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith('/admin/titles/remote-title', expect.objectContaining({ method: 'PATCH' }));

  const nav = within(screen.getByRole('navigation', { name: 'Workspace' }));
  fireEvent.click(nav.getByRole('link', { name: 'Categories' }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit Movies' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByText('Server saved category')).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith('/admin/categories/movies', expect.objectContaining({ method: 'PATCH' }));
});

test('shows a backend load error and retries without demo fallback', async () => {
  const answer = request.getMockImplementation();
  let failTitles = true;
  request.mockImplementation(async (path, options) => {
    if (path === '/admin/titles' && failTitles) { failTitles = false; throw Object.assign(new Error('Backend unavailable'), { status: 503 }); }
    return answer(path, options);
  });
  render(<Workspace />);
  expect(await screen.findByRole('heading', { name: 'Backend not connected' })).toBeInTheDocument();
  expect(screen.getByText('Backend unavailable')).toBeInTheDocument();
  expect(screen.queryByText('Beyond the Dunes')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Backend film')).toBeInTheDocument();
});

test('uploads local title assets before sending the catalog payload', async () => {
  const file = new File(['fixture'], 'poster.png', { type: 'image/png' });
  const url = 'https://api.test/api/media/uploads/images/poster.png';
  const originalFetch = global.fetch;
  global.fetch = jest.fn(async () => ({ ok: true, status: 201, json: async () => ({ success: true, data: { kind: 'url', url, format: 'image' } }) }));
  try {
    request.mockImplementationOnce(async (_, { body }) => ({ ...body, id: 'title-id' }));
    const [saved] = await saveTitle(initialContent({ name: 'With poster', assets: {
      poster: { id: 'local-id', kind: 'local', name: file.name, file },
    } }), null, []);
    const [uploadUrl, upload] = global.fetch.mock.calls[0];
    expect(uploadUrl).toBe('https://api.test/api/admin/uploads?type=image&name=poster.png');
    expect(upload).toMatchObject({ method: 'POST', credentials: 'include', body: file, headers: { 'Content-Type': 'image/png' } });
    expect(request).toHaveBeenNthCalledWith(1, '/admin/titles', expect.objectContaining({ method: 'POST' }));
    expect(saved.assets.poster).toEqual({ kind: 'url', url, format: 'image', name: file.name });
  } finally {
    global.fetch = originalFetch;
  }
});

test('uses explicit reporting windows and never labels an unconfirmed response as all time', async () => {
  const signal = new AbortController().signal;
  request.mockResolvedValue({ labels: [], values: [] });
  await loadReport('Day', signal);
  expect(request).toHaveBeenLastCalledWith('/admin/analytics?days=1', { signal });
  await loadReport('Year', signal);
  expect(request).toHaveBeenLastCalledWith('/admin/analytics?days=365', { signal });
  await expect(loadReport('All', signal)).rejects.toThrow(/did not confirm an all-time range/);
  expect(request).toHaveBeenLastCalledWith('/admin/analytics?range=all', { signal });
  request.mockResolvedValue({ labels: [], values: [], range: 'all' });
  await expect(loadReport('All', signal)).resolves.toMatchObject({ range: 'all' });
});

test('shows backend analytics in the dashboard and keeps catalog visible if a report fails', async () => {
  render(<Workspace />);
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Workspace' })).getByRole('link', { name: 'Analytics' }));
  const performance = within(await screen.findByRole('region', { name: 'Performance' }));
  expect(await performance.findByText('Nov 30')).toBeInTheDocument();
  expect(screen.queryByText('Workspace data')).not.toBeInTheDocument();
  expect(screen.queryByText('Demo data')).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox', { name: 'Reporting period' }), { target: { value: 'All' } });
  expect(await performance.findByRole('alert')).toHaveTextContent(/load performance/);
  expect(performance.queryByText('Nov 30')).not.toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Catalog mix' })).toBeInTheDocument();
});

test('requires the backend to acknowledge deletion and sends the title version', async () => {
  const title = { id: 'title/one', etag: '"v2"' };
  request.mockRejectedValueOnce(new Error('Deletion unavailable'));
  await expect(deleteTitle(title)).rejects.toThrow('Deletion unavailable');
  request.mockResolvedValueOnce(undefined);
  await expect(deleteTitle(title)).resolves.toBeUndefined();
  expect(request).toHaveBeenLastCalledWith('/admin/titles/title%2Fone', { method: 'DELETE', headers: { 'If-Match': '"v2"' } });
});


test('keeps the admin workspace closed until the backend confirms a session', async () => {
  window.history.replaceState(null, '', '/categories');
  render(<App />);
  expect(screen.queryByRole('navigation', { name: 'Workspace' })).not.toBeInTheDocument();
  expect(await screen.findByRole('heading', { name: 'Sign in to Studio' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/login');
  expect(screen.queryByRole('navigation', { name: 'Workspace' })).not.toBeInTheDocument();
  expect(request.mock.calls.map(([path]) => path)).toEqual(['/admin/auth/me']);
});
