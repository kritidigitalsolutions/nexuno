import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from './App';
import { request } from 'shared/api/client';
import { managementFixtures } from 'features/management/data/managementFixtures';
import { initialContent } from 'features/catalog/catalogModel';
import { saveTitle } from 'features/catalog/catalogRepository';

jest.mock('shared/api/client', () => ({
  isDemo: false, request: jest.fn(),
  ApiError: class extends Error {},
}));

beforeEach(() => {
  request.mockReset();
  request.mockImplementation(async (path, options) => {
    if (path === '/admin/titles') return [{ id: 'remote-title', name: 'Backend film', date: '2026-12-01', status: 'Draft' }];
    if (path === '/admin/console') return managementFixtures;
    if (path === '/admin/profile') return { name: 'Backend Admin', email: '', title: '' };
    if (path === '/admin/analytics?days=30') return { labels: ['Nov 30'], values: [14], subscribers: '71', hours: '14K', revenue: '₹123' };
    if (path === '/admin/titles/remote-title') return { ...options.body, name: 'Server saved film' };
    if (path === '/admin/categories/movies') return { ...options.body, name: 'Server saved category' };
    throw new Error(`Unexpected test request ${path}`);
  });
});

test('renders HTTP data and uses feature repositories for title and category saves', async () => {
  render(<App />);
  expect(await screen.findByText('Backend film')).toBeInTheDocument();
  expect(await screen.findByText('14K')).toBeInTheDocument();
  expect(screen.queryByText('Demo workspace')).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Edit Backend film' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  expect(await screen.findByText('Server saved film')).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith('/admin/titles/remote-title', expect.objectContaining({ method: 'PATCH' }));

  const nav = within(screen.getByRole('navigation', { name: 'Workspace' }));
  fireEvent.click(nav.getByRole('button', { name: 'Categories' }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit Movies' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByText('Server saved category')).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith('/admin/categories/movies', expect.objectContaining({ method: 'PATCH' }));
});

test('shows a backend load error and retries without demo fallback', async () => {
  request.mockRejectedValueOnce(new Error('Backend unavailable'));
  render(<App />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Backend unavailable');
  expect(screen.queryByText('Beyond the Dunes')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(screen.getByText('Backend film')).toBeInTheDocument());
});

test('uploads local title assets before sending the catalog payload', async () => {
  const file = new File(['fixture'], 'poster.png', { type: 'image/png' });
  const url = 'https://cdn.example.test/poster.png';
  request.mockResolvedValueOnce({ id: 'media-id', url });
  request.mockImplementationOnce(async (_, { body }) => ({ ...body, id: 'title-id' }));
  const [saved] = await saveTitle(initialContent({ name: 'With poster', assets: {
    poster: { id: 'local-id', kind: 'local', name: file.name, file },
  } }), null, []);
  const [uploadPath, upload] = request.mock.calls[0];
  expect(uploadPath).toBe('/admin/media');
  expect(upload.body.get('clientAssetId')).toBe('local-id');
  expect(upload.body.get('file')).toBe(file);
  expect(request).toHaveBeenNthCalledWith(2, '/admin/titles', expect.objectContaining({ method: 'POST' }));
  expect(saved.assets.poster).toEqual({ id: 'media-id', name: file.name, kind: 'url', url });
});
