import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { randomUUID } from 'crypto';
import Avatars from './Avatars';

beforeAll(() => {
  global.crypto ??= {};
  global.crypto.randomUUID ??= randomUUID;
});

const json = (data, status = 200) => Promise.resolve({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => 'application/json' },
  json: async () => data,
});
const avatar = (id, name, extra = {}) => ({
  id, name, category: 'General', status: 'Published', sortOrder: 1,
  imageUrl: `http://localhost:8080/api/media/avatars/${id}`, source: 'upload', ...extra,
});

describe('Avatars page', () => {
  const originalFetch = global.fetch;
  const originalHeaders = global.Headers;
  let signedIn;
  let stored;
  beforeEach(() => {
    global.Headers ??= Map;
    signedIn = false;
    stored = [avatar('a1', 'Explorer')];
    global.fetch = jest.fn((url, options = {}) => {
      const method = options.method || 'GET';
      const body = options.body ? JSON.parse(options.body) : undefined;
      if (url.endsWith('/admin/auth/login')) {
        signedIn = body.email === 'admin@gmail.com' && body.password === '123456';
        return signedIn ? json({ success: true, data: { token: 't' } }) : json({ message: 'Incorrect email or password.' }, 401);
      }
      if (!signedIn) return json({ message: 'Sign in to continue.', code: 'UNAUTHORIZED' }, 401);
      if (url.endsWith('/admin/avatars') && method === 'GET') return json({ success: true, data: stored });
      if (url.endsWith('/admin/avatars') && method === 'POST') {
        const created = avatar('a2', body.name, { category: body.category, status: body.status, sortOrder: body.sortOrder, uploaded: body.image });
        stored = [...stored, created];
        return json({ success: true, data: created }, 201);
      }
      if (url.endsWith('/admin/avatars/a1') && method === 'DELETE') {
        stored = stored.filter(item => item.id !== 'a1');
        return json({ success: true, data: { id: 'a1', profilesCleared: 0 } });
      }
      return json({ message: 'Not found' }, 404);
    });
  });
  afterEach(() => {
    global.fetch = originalFetch;
    global.Headers = originalHeaders;
  });

  test('signs in to the backend, uploads an avatar and deletes one', async () => {
    render(<Avatars />);
    const form = await screen.findByRole('heading', { name: 'Sign in to the backend' });
    expect(form).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Admin email'), { target: { value: 'admin@gmail.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    const table = within(await screen.findByRole('table', { name: 'Avatars' }));
    expect(table.getByText('Explorer')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add avatar' }));
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.change(dialog.getByLabelText('Avatar name'), { target: { value: 'Pilot' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Upload file' }));
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], 'pilot.png', { type: 'image/png' });
    fireEvent.change(dialog.getByLabelText('Artwork file'), { target: { files: [file] } });
    fireEvent.click(dialog.getByRole('button', { name: 'Add avatar' }));

    expect(await screen.findByText('Avatar added.')).toHaveAttribute('role', 'status');
    expect(within(screen.getByRole('table', { name: 'Avatars' })).getByText('Pilot')).toBeInTheDocument();
    const upload = JSON.parse(global.fetch.mock.calls.find(([url, options]) => url.endsWith('/admin/avatars') && options.method === 'POST')[1].body);
    expect(upload).toMatchObject({ name: 'Pilot', category: 'General', status: 'Published' });
    expect(upload.image).toMatch(/^data:image\/png;base64,/);

    fireEvent.click(screen.getByRole('button', { name: 'Delete Explorer' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete avatar' }));
    await waitFor(() => expect(screen.queryByText('Explorer')).not.toBeInTheDocument());
    expect(screen.getByText('Avatar deleted.')).toBeInTheDocument();
  });

  test('explains when the backend is not running', async () => {
    global.fetch = jest.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    render(<Avatars />);
    expect(await screen.findByRole('heading', { name: 'Backend not connected' })).toBeInTheDocument();
    expect(screen.getByText(/unreachable at http:\/\/localhost:8080\/api/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add avatar' })).not.toBeInTheDocument();
  });
});
