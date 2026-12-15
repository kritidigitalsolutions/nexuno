import { fireEvent, render, screen, within } from '@testing-library/react';
import { Workspace } from './App';

const json = (data, status = 200) => Promise.resolve({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => 'application/json' },
  json: async () => data,
});

// The Studio runs as the local demo (no REACT_APP_API_BASE_URL), but on localhost the Content
// Library reads the titles from the local backend (http://localhost:8080/api).
describe('Content Library from the backend', () => {
  const originalFetch = global.fetch;
  const originalHeaders = global.Headers;
  let signedIn;
  let patches;
  beforeEach(() => {
    patches = [];
    global.Headers ??= Map;
    signedIn = false;
    global.fetch = jest.fn((url, options = {}) => {
      const body = options.body ? JSON.parse(options.body) : undefined;
      if (url.endsWith('/admin/auth/login')) {
        signedIn = body.email === 'admin@gmail.com' && body.password === '123456';
        return signedIn ? json({ success: true, data: { token: 't' } }) : json({ message: 'Incorrect email or password.' }, 401);
      }
      if (!signedIn) return json({ message: 'Sign in to continue.', code: 'UNAUTHORIZED' }, 401);
      if (url.endsWith('/admin/titles')) {
        return json({ success: true, data: [
          { id: 'db1', etag: '"v0"', name: 'Database Film', type: 'Film', status: 'Published', categoryId: 'c1', date: '2026-12-14', priority: null, assets: {}, episodes: [], subtitles: [] },
          { id: 'db2', etag: '"v0"', name: 'Second Show', type: 'Series', status: 'Published', categoryId: 'c1', date: '2026-12-13', priority: 1, assets: {}, episodes: [], subtitles: [] },
        ] });
      }
      if (url.endsWith('/admin/titles/db1') && options.method === 'PATCH') {
        patches.push([body, new Headers(options.headers).get('If-Match')]);
        return json({ success: true, data: { ...body, id: 'db1', etag: '"v1"' } });
      }
      if (url.endsWith('/admin/categories')) return json({ success: true, data: [{ id: 'c1', name: 'Originals', order: 1, state: 'Visible' }] });
      return json({ message: 'Not found' }, 404);
    });
  });
  afterEach(() => {
    global.fetch = originalFetch;
    global.Headers = originalHeaders;
    window.history.replaceState(null, '', '/');
    localStorage.removeItem('bhiyu-admin-titles');
  });

  test('asks for the backend sign-in, then lists the database titles instead of the demo catalog', async () => {
    render(<Workspace />);
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Workspace' })).getByRole('link', { name: 'Content Library' }));
    expect(await screen.findByRole('heading', { name: 'Sign in to the backend' })).toBeInTheDocument();
    expect(screen.queryByText('Big Buck Bunny')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Upload content/ })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Admin email'), { target: { value: 'admin@gmail.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect((await screen.findAllByText('Database Film')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Big Buck Bunny')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Upload content/ })).toBeInTheDocument();
  });

  test('sets the app priority from the list and sorts by it', async () => {
    signedIn = true;
    render(<Workspace />);
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Workspace' })).getByRole('link', { name: 'Content Library' }));
    fireEvent.click(await screen.findByRole('button', { name: 'No app priority for Database Film. Change' }));
    const dialog = within(screen.getByRole('dialog', { name: 'App priority' }));
    fireEvent.change(dialog.getByLabelText('Priority'), { target: { value: '0.5' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Save priority' }));
    expect(dialog.getByRole('alert')).toHaveTextContent('whole number from 1 to 9999');
    fireEvent.change(dialog.getByLabelText('Priority'), { target: { value: '1' } });
    expect(dialog.getByText(/Also priority 1: Second Show/)).toBeInTheDocument();
    fireEvent.change(dialog.getByLabelText('Priority'), { target: { value: '2' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Save priority' }));
    expect(await screen.findByText('Database Film is now priority 2 in the app.')).toBeInTheDocument();
    expect(patches).toHaveLength(1);
    expect(patches[0][0]).toMatchObject({ name: 'Database Film', priority: 2 });
    expect(patches[0][1]).toBe('"v0"');
    expect(screen.getByRole('button', { name: 'App priority 2 for Database Film. Change' })).toHaveTextContent('#2');

    const order = () => screen.getAllByRole('row').slice(1).map(row => within(row).getByRole('button', { name: /app priority/i }).getAttribute('aria-label'));
    expect(order()[0]).toMatch(/Database Film/);
    fireEvent.change(screen.getByRole('combobox', { name: 'Sort titles' }), { target: { value: 'priority' } });
    expect(order()).toEqual(['App priority 1 for Second Show. Change', 'App priority 2 for Database Film. Change']);
  });
});
