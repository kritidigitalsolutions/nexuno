import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from './App';

// As in the production build: the demo sign-in is off and a backend address is set.
jest.mock('features/auth/demoSession', () => ({ ...jest.requireActual('features/auth/demoSession'), demoLoginEnabled: false, readDemoAdminEmail: () => '', demoLoginDefaults: () => ({}) }));

const admin = { id: 'a1', name: 'Nexuno Studio', email: 'owner@nexuno.io', role: 'super_admin' };
const originalFetch = global.fetch;
const originalHeaders = global.Headers;
let signedIn;
let calls;
let down;

beforeEach(() => {
  signedIn = false;
  down = false;
  calls = [];
  global.Headers ??= Map;
  const json = (data, status = 200) => Promise.resolve({ ok: status < 300, status, headers: { get: () => 'application/json' }, json: async () => data });
  global.fetch = jest.fn((url, { method = 'GET', body, credentials } = {}) => {
    if (down) return Promise.reject(new TypeError('Failed to fetch'));
    const path = new URL(url).pathname.replace('/api', '');
    const data = body ? JSON.parse(body) : undefined;
    calls.push({ path, method, data, credentials });
    if (path === '/admin/auth/login') {
      if (data.password === 'locked') return json({ message: 'Too many failed sign-in attempts. Try again in 15 minutes.', code: 'ADMIN_LOCKED' }, 429);
      signedIn = data.email === admin.email && data.password === 'right-password';
      return signedIn ? json({ success: true, data: { token: 'secret-token', admin } }) : json({ message: 'No match.' }, 401);
    }
    if (path === '/admin/auth/logout') { signedIn = false; return json({ success: true }); }
    if (!signedIn) return json({ message: 'Sign in.', code: 'ADMIN_AUTH_REQUIRED' }, 401);
    if (path === '/admin/auth/me') return json({ success: true, data: admin });
    if (path === '/admin/auth/credentials') return json({ success: true, data: { admin: { ...admin, email: data.email }, passwordChanged: true } });
    return json({ success: true, data: [] });
  });
});
afterEach(() => {
  global.fetch = originalFetch;
  global.Headers = originalHeaders;
  window.history.replaceState(null, '', '/');
});

async function submit(password) {
  fireEvent.change(await screen.findByLabelText('Email address'), { target: { value: ` ${admin.email}` } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: /^Sign in/ }));
}

test('opens nothing without a backend session, refuses wrong passwords and returns to the page asked for', async () => {
  window.history.replaceState(null, '', '/categories');
  render(<App />);
  expect(await screen.findByRole('heading', { name: 'Sign in to Studio' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/login');
  expect(screen.queryByRole('navigation', { name: 'Workspace' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /demo/i })).not.toBeInTheDocument();

  await submit('wrong');
  expect(await screen.findByRole('alert')).toHaveTextContent('does not match');
  await submit('locked');
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Try again in 15 minutes'));

  await submit('right-password');
  expect(await screen.findByRole('heading', { name: 'Categories', level: 1 })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/categories');
  expect(calls.every(call => call.credentials === 'include')).toBe(true);
  expect(JSON.stringify({ ...localStorage })).not.toContain('secret-token');
});

test('keeps an existing session, changes the password on the backend and signs out there', async () => {
  signedIn = true;
  window.history.replaceState(null, '', '/profile');
  render(<App />);
  expect(await screen.findByLabelText('Admin email')).toHaveValue(admin.email);
  fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'right-password' } });
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'another-password' } });
  fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'another-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save sign-in details' }));
  expect(await screen.findByText('Admin sign-in details saved.')).toBeInTheDocument();
  expect(calls.find(call => call.path === '/admin/auth/credentials')).toMatchObject({
    method: 'PUT', data: { email: admin.email, currentPassword: 'right-password', newPassword: 'another-password' },
  });

  fireEvent.click(screen.getByRole('button', { name: 'Open your profile' }));
  fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
  expect(await screen.findByRole('heading', { name: 'Sign in to Studio' })).toBeInTheDocument();
  expect(calls.some(call => call.path === '/admin/auth/logout' && call.method === 'POST')).toBe(true);
  expect(signedIn).toBe(false);
});

test('shows the sign-in page with the reason when the backend is down', async () => {
  down = true;
  render(<App />);
  expect(await screen.findByText(/backend is unreachable/i)).toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'Workspace' })).not.toBeInTheDocument();
});
