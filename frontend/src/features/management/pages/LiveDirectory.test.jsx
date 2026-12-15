import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import LiveDirectory from './LiveDirectory';

const json = (data, status = 200) => Promise.resolve({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => 'application/json' },
  json: async () => data,
});
const viewer = (id, name, extra = {}) => ({
  id, accountId: `BHY-${id}`, name, email: '', mobile: '', country: 'India', language: 'English', joined: '2026-12-14',
  state: 'Active', plan: null, planExpiresAt: null, lastLoginAt: '2026-12-14T05:52:05.000Z', lastActiveAt: null,
  loginCount: 1, pushDevices: 0, fcmTokenUpdatedAt: null, ...extra,
});

describe('Users and Subscribed Users from the backend', () => {
  const originalFetch = global.fetch;
  const originalHeaders = global.Headers;
  let signedIn;
  let users;
  const patches = [];
  beforeEach(() => {
    global.Headers ??= Map;
    signedIn = false;
    patches.length = 0;
    users = [
      viewer('u1', 'Anaya Sharma', { mobile: '+91 8273243959', pushDevices: 2, plan: 'Premium' }),
      viewer('u2', 'Rohan Das', { email: 'rohan@gmail.com' }),
    ];
    global.fetch = jest.fn((url, options = {}) => {
      const method = options.method || 'GET';
      const body = options.body ? JSON.parse(options.body) : undefined;
      if (url.endsWith('/admin/auth/login')) {
        signedIn = body.email === 'admin@gmail.com' && body.password === '123456';
        return signedIn ? json({ success: true, data: { token: 't' } }) : json({ message: 'Incorrect email or password.' }, 401);
      }
      if (!signedIn) return json({ message: 'Sign in to continue.', code: 'UNAUTHORIZED' }, 401);
      if (url.includes('/admin/users?')) return json({ success: true, data: { items: users, total: users.length, page: 1, limit: 200 } });
      if (url.endsWith('/admin/subscriptions')) {
        return json({ success: true, data: [{ id: 's1', user: 'u1', userName: 'Anaya Sharma', plan: 'p1', planName: 'Premium', state: 'Active', subscribedAt: '2026-12-14', expiresAt: '2027-01-13' }] });
      }
      if (url.endsWith('/admin/plans')) return json({ success: true, data: [{ id: 'p1', name: 'Premium', amount: 299, cycle: 'Monthly', state: 'Active' }] });
      if (url.includes('/admin/users/') && method === 'PATCH') {
        patches.push(body);
        const id = url.split('/').pop();
        users = users.map(user => user.id === id ? { ...user, state: body.state } : user);
        return json({ success: true, data: users.find(user => user.id === id) });
      }
      return json({ message: 'Not found' }, 404);
    });
  });
  afterEach(() => {
    global.fetch = originalFetch;
    global.Headers = originalHeaders;
  });

  async function signIn() {
    fireEvent.change(await screen.findByLabelText('Admin email'), { target: { value: 'admin@gmail.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  }

  test('lists the database viewers, shows details and blocks through the backend', async () => {
    render(<LiveDirectory titles={[]} />);
    expect(screen.getByRole('heading', { name: 'Users', level: 1 })).toBeInTheDocument();
    await signIn();
    const table = within(await screen.findByRole('table', { name: 'Viewer accounts' }));
    const anaya = within(table.getByRole('row', { name: /Anaya Sharma/ }));
    expect(anaya.getByRole('cell', { name: '+91 8273243959' })).toBeInTheDocument();
    expect(table.getByRole('cell', { name: 'rohan@gmail.com' })).toBeInTheDocument();
    // No local-only editing for database viewers.
    expect(screen.queryByRole('button', { name: 'Edit Anaya Sharma' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete Anaya Sharma' })).not.toBeInTheDocument();
    expect(screen.queryByText('Arjun Mehta')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'View Anaya Sharma' }));
    const details = within(screen.getByRole('dialog', { name: 'Account details' }));
    expect(details.getByText('BHY-u1')).toBeInTheDocument();
    expect(details.getByText('2 devices registered')).toBeInTheDocument();
    expect(details.getByRole('region', { name: 'Subscription details' })).toHaveTextContent('Premium');
    expect(details.queryByRole('button', { name: 'Edit user' })).not.toBeInTheDocument();
    fireEvent.click(details.getByRole('button', { name: 'Watchlist' }));
    expect(details.getByText('Viewer activity isn’t connected for this account.')).toBeInTheDocument();
    fireEvent.click(details.getByRole('button', { name: 'Close account details' }));

    fireEvent.click(screen.getByRole('button', { name: 'Block Anaya Sharma' }));
    fireEvent.click(screen.getByRole('button', { name: 'Block account', exact: true }));
    expect(await screen.findByRole('button', { name: 'Unblock Anaya Sharma' })).toBeInTheDocument();
    expect(patches).toEqual([{ state: 'Suspended' }]);
    expect(screen.getByRole('status')).toHaveTextContent('Viewer account blocked.');
  });

  test('Subscribed Users lists backend subscriptions without a local editor', async () => {
    render(<LiveDirectory subscriptions titles={[]} />);
    await signIn();
    const table = within(await screen.findByRole('table', { name: 'Subscription directory' }));
    expect(table.getByRole('row', { name: /Anaya Sharma/ })).toHaveTextContent('Premium');
    expect(table.queryByRole('button', { name: 'Edit subscription for Anaya Sharma' })).not.toBeInTheDocument();
    fireEvent.click(table.getByRole('button', { name: 'View subscription for Anaya Sharma' }));
    expect(screen.getByRole('dialog', { name: 'Subscription details' })).toHaveTextContent('13 Jan 2027');
  });

  test('says when the backend is unreachable', async () => {
    global.fetch = jest.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    render(<LiveDirectory titles={[]} />);
    expect(await screen.findByRole('heading', { name: 'Backend not connected' })).toBeInTheDocument();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
  });
});
