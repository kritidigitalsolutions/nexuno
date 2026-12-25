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
const title = (id, name, profileId, extra) => ({ id, profileId, contentId: 'c' + id, title: name, type: 'film', ageRating: 'U', posterUrl: null, ...extra });
/** GET /admin/users/:id for a viewer of the list. */
const detailOf = user => ({
  ...user, countryCode: user.mobile ? '+91' : '', mobileNumber: user.mobile.replace('+91 ', ''), dateOfBirth: '1998-04-21', googleLinked: false,
  profileCompleted: true, createdAt: '2026-12-14T05:52:05.000Z', signedInDevices: 2,
  profiles: [
    { id: user.id, name: user.name, type: 'Adult', isMain: true, maxRating: 'A' },
    { id: 'kid1', name: 'Aarav', type: 'Kids', isMain: false, maxRating: 'U/A 7+' },
  ],
  watchlist: [title('w1', 'Custody', user.id, { addedAt: '2026-12-15T05:00:00.000Z' }), title('w2', 'Cartoon', 'kid1', { addedAt: '2026-12-16T05:00:00.000Z' })],
  watchHistory: [
    title('h1', 'Quest', 'kid1', { type: 'series', episode: { seasonNumber: 1, episodeNumber: 2, title: 'The Map' }, positionSeconds: 100, durationSeconds: 100, completed: true, lastWatchedAt: '2026-12-16T05:00:00.000Z' }),
    title('h2', 'Custody', user.id, { episode: null, positionSeconds: 30, durationSeconds: 120, completed: false, lastWatchedAt: '2026-12-15T05:00:00.000Z' }),
  ],
  payments: [{ id: 's1', planName: 'Premium', state: 'Active', totalAmount: 352.82, paymentMethod: 'upi', paymentGateway: 'razorpay', invoiceNumber: 'BHY-1', subscribedAt: '2026-12-14', expiresAt: '2027-01-13' }],
  devices: [{ id: 'd1', platform: 'android', appVersion: '1.4.0', lastSeenAt: '2026-12-16T05:00:00.000Z' }],
  logins: [{ id: 'l1', event: 'login', provider: 'google', ipAddress: '10.0.0.7', userAgent: 'Dart/3.5', loginAt: '2026-12-16T05:00:00.000Z', lastActiveAt: null }],
  preferences: {
    playback: { videoQuality: '1080p', audioLanguage: 'Hindi', subtitleLanguage: 'Off', autoplayNextEpisode: true, skipIntro: true, dataSaver: false },
    notifications: { all: true, newReleases: true, newEpisodes: true, continueWatching: false, billing: false, offers: false },
    language: { appLanguage: 'English', contentLanguages: ['Hindi'] },
    parental: { enabled: true, allowedRating: 'U/A 13+' },
    theme: 'dark',
  },
});

describe('Users and Subscribed Users from the backend', () => {
  const originalFetch = global.fetch;
  const originalHeaders = global.Headers;
  let signedIn;
  let users;
  let failWith;
  const patches = [];
  const deleted = [];
  const granted = [];
  beforeEach(() => {
    global.Headers ??= Map;
    signedIn = false;
    failWith = null;
    patches.length = deleted.length = granted.length = 0;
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
      if (failWith) return failWith;
      if (url.endsWith('/admin/subscriptions') && method === 'POST') {
        granted.push(body);
        return json({ success: true, data: { id: 's2', user: body.userId, plan: body.planId, planName: 'Family', state: 'Active', subscribedAt: '2026-12-20', expiresAt: '2027-01-19' } }, 201);
      }
      if (url.endsWith('/admin/subscriptions')) {
        return json({ success: true, data: [{ id: 's1', user: 'u1', userName: 'Anaya Sharma', plan: 'p1', planName: 'Premium', state: 'Active', subscribedAt: '2026-12-14', expiresAt: '2027-01-13' }] });
      }
      if (url.endsWith('/admin/plans')) return json({ success: true, data: [{ id: 'p1', name: 'Premium', amount: 299, cycle: 'Monthly', state: 'Active' }, { id: 'p2', name: 'Family', amount: 499, cycle: 'Monthly', state: 'Active' }] });
      if (url.includes('/admin/users/') && method === 'PATCH') {
        patches.push(body);
        const id = url.split('/').pop();
        users = users.map(user => user.id === id ? { ...user, ...body } : user);
        return json({ success: true, data: users.find(user => user.id === id) });
      }
      if (url.includes('/admin/users/') && method === 'DELETE') {
        deleted.push(url.split('/').pop());
        return json({ success: true, message: 'Viewer account deleted.' });
      }
      if (url.includes('/admin/users/')) return json({ success: true, data: detailOf(users.find(user => user.id === url.split('/').pop())) });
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

  async function openUsers() {
    render(<LiveDirectory />);
    await signIn();
    return within(await screen.findByRole('table', { name: 'Viewer accounts' }));
  }

  test('lists the database viewers and blocks through the backend', async () => {
    const table = await openUsers();
    expect(screen.getByRole('heading', { name: 'Users', level: 1 })).toBeInTheDocument();
    const anaya = within(table.getByRole('row', { name: /Anaya Sharma/ }));
    expect(anaya.getByRole('cell', { name: '+91 8273243959' })).toBeInTheDocument();
    expect(table.getByRole('cell', { name: 'rohan@gmail.com' })).toBeInTheDocument();
    expect(anaya.getAllByRole('button').map(button => button.title)).toEqual(['View Anaya Sharma', 'Edit Anaya Sharma', 'Block Anaya Sharma', 'Delete Anaya Sharma']);

    fireEvent.click(screen.getByRole('button', { name: 'Block Anaya Sharma' }));
    fireEvent.click(screen.getByRole('button', { name: 'Block account', exact: true }));
    expect(await screen.findByRole('button', { name: 'Unblock Anaya Sharma' })).toBeInTheDocument();
    expect(patches).toEqual([{ state: 'Suspended' }]);
    expect(screen.getByRole('status')).toHaveTextContent('Viewer account blocked.');
  });

  test('View shows everything stored about the viewer', async () => {
    await openUsers();
    fireEvent.click(screen.getByRole('button', { name: 'View Anaya Sharma' }));
    const details = within(screen.getByRole('dialog', { name: 'Account details' }));
    const profile = await details.findByRole('region', { name: 'Profile information' });
    expect(profile).toHaveTextContent('BHY-u1');
    expect(profile).toHaveTextContent('+91 8273243959');
    expect(profile).toHaveTextContent('21 Apr 1998');
    expect(profile).toHaveTextContent('2 devices');
    const profiles = within(details.getByRole('region', { name: 'Profiles' })).getAllByRole('listitem');
    expect(profiles[0]).toHaveTextContent('Main profile · All content');
    expect(profiles[1]).toHaveTextContent('AaravContent up to U/A 7+1 in watchlist · 1 watchedKids');
    expect(details.getByRole('region', { name: 'Subscription details' })).toHaveTextContent('Premium');

    fireEvent.click(details.getByRole('button', { name: 'Watchlist' }));
    const names = () => details.getAllByRole('listitem').map(item => item.querySelector('strong').textContent);
    expect(names()).toEqual(['Cartoon', 'Custody']);
    fireEvent.change(details.getByRole('combobox', { name: 'Filter profile' }), { target: { value: 'kid1' } });
    expect(names()).toEqual(['Cartoon']);

    fireEvent.click(details.getByRole('button', { name: 'Watch history' }));
    expect(names()).toEqual(['Quest', 'Custody']);
    expect(details.getAllByRole('listitem')[0]).toHaveTextContent('Series · U · S1 E2 The Map');
    expect(details.getAllByRole('listitem')[0]).toHaveTextContent('Completed');
    expect(details.getAllByRole('listitem')[1]).toHaveTextContent('25%');
    fireEvent.change(details.getByRole('combobox', { name: 'Filter playback status' }), { target: { value: 'started' } });
    expect(names()).toEqual(['Custody']);

    fireEvent.click(details.getByRole('button', { name: 'Plans and payments' }));
    expect(details.getByRole('listitem')).toHaveTextContent('₹352.82 including tax · UPI');
    expect(details.getByRole('listitem')).toHaveTextContent('Invoice BHY-1');
    fireEvent.click(details.getByRole('button', { name: 'Devices and sign-ins' }));
    expect(details.getByRole('region', { name: 'Devices for push notifications' })).toHaveTextContent('AndroidApp version 1.4.0');
    expect(details.getByRole('region', { name: 'Sign-in history' })).toHaveTextContent('Signed in with Google');
    fireEvent.click(details.getByRole('button', { name: 'App settings' }));
    expect(details.getByRole('region', { name: 'Parental controls' })).toHaveTextContent('Allowed ratingU/A 13+');

    fireEvent.click(details.getByRole('button', { name: 'Edit user' }));
    expect(screen.queryByRole('dialog', { name: 'Account details' })).not.toBeInTheDocument();
    expect(await screen.findByLabelText('Full name')).toHaveValue('Anaya Sharma');
  });

  test('View says why an account did not load and tries again', async () => {
    await openUsers();
    failWith = json({ message: 'This viewer account was not found.' }, 404);
    fireEvent.click(screen.getByRole('button', { name: 'View Anaya Sharma' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This viewer account was not found.');
    failWith = null;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'Profile information' })).toBeInTheDocument();
  });

  test('Edit sends only what changed, keeps the form open on an error and assigns a plan', async () => {
    const table = await openUsers();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Anaya Sharma' }));
    const form = within(screen.getByRole('dialog', { name: 'Edit user' }));
    const type = (label, value) => fireEvent.change(form.getByLabelText(label), { target: { value } });
    await form.findByLabelText('Full name');
    type('Full name', 'Anaya S');
    type(/^Mobile number/, '9876500000');
    type('Type of Aarav', 'Teen');

    failWith = json({ message: 'This mobile number is already in use.', code: 'MOBILE_TAKEN' }, 409);
    fireEvent.click(form.getByRole('button', { name: 'Save changes' }));
    expect(await form.findByRole('alert')).toHaveTextContent('This mobile number is already in use.');
    failWith = null;

    fireEvent.click(form.getByRole('button', { name: 'Change plan' }));
    const plan = within(screen.getByRole('dialog', { name: 'Change plan' }));
    fireEvent.change(plan.getByLabelText('Plan'), { target: { value: 'p2' } });
    fireEvent.click(plan.getByRole('button', { name: 'Save plan' }));
    await waitFor(() => expect(form.getByRole('region', { name: 'Subscription details' })).toHaveTextContent('Family'));
    expect(granted).toEqual([{ userId: 'u1', planId: 'p2' }]);
    expect(form.getByLabelText('Full name')).toHaveValue('Anaya S');

    fireEvent.click(form.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(table.getByRole('row', { name: /Anaya S / })).toHaveTextContent('Family'));
    expect(patches).toEqual([{ name: 'Anaya S', mobile: '9876500000', countryCode: '+91', profiles: [{ id: 'kid1', type: 'Teen' }] }]);
    expect(screen.queryByRole('dialog', { name: 'Edit user' })).not.toBeInTheDocument();
  });

  test('Delete asks first, then removes the viewer', async () => {
    const table = await openUsers();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Rohan Das' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Delete viewer account?' }));
    expect(dialog.getByText('rohan@gmail.com')).toBeInTheDocument();
    fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
    expect(deleted).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'Delete Rohan Das' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }));
    await waitFor(() => expect(table.queryByRole('row', { name: /Rohan Das/ })).not.toBeInTheDocument());
    expect(deleted).toEqual(['u2']);
    expect(screen.getByRole('status')).toHaveTextContent('Viewer account deleted.');
  });

  test('asks for a new sign-in when the admin session has ended', async () => {
    await openUsers();
    signedIn = false;
    fireEvent.click(screen.getByRole('button', { name: 'View Anaya Sharma' }));
    expect(await screen.findByLabelText('Admin email')).toBeInTheDocument();
  });

  test('Subscribed Users lists backend subscriptions without a local editor', async () => {
    render(<LiveDirectory subscriptions />);
    await signIn();
    const table = within(await screen.findByRole('table', { name: 'Subscription directory' }));
    expect(table.getByRole('row', { name: /Anaya Sharma/ })).toHaveTextContent('Premium');
    expect(table.queryByRole('button', { name: 'Edit subscription for Anaya Sharma' })).not.toBeInTheDocument();
    fireEvent.click(table.getByRole('button', { name: 'View subscription for Anaya Sharma' }));
    expect(screen.getByRole('dialog', { name: 'Subscription details' })).toHaveTextContent('13 Jan 2027');
  });

  test('says when the backend is unreachable', async () => {
    global.fetch = jest.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    render(<LiveDirectory />);
    expect(await screen.findByRole('heading', { name: 'Backend not connected' })).toBeInTheDocument();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
  });
});
