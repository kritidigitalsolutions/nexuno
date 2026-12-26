import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { backendForEachTest, openPanel, refusal } from 'testing/studioBackend';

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

const subscription = values => ({ id: 's1', user: 'u1', userName: 'Anaya Sharma', userMobile: '+91 8273243959', plan: 'p1', planName: 'Premium', cycle: 'Monthly', state: 'Active',
  amount: 299, taxAmount: 53.82, totalAmount: 352.82, paymentMethod: 'upi', paymentGateway: 'razorpay', invoiceNumber: 'BHY-1', paidAt: '2026-12-14T06:00:00.000Z',
  subscribedAt: '2026-12-14', expiresAt: '2027-01-13', endsAt: '2027-01-13T18:29:59.999Z', createdAt: '2026-12-14T06:00:00.000Z', ...values });
const backend = backendForEachTest(() => ({
  users: [
    viewer('u1', 'Anaya Sharma', { mobile: '+91 8273243959', pushDevices: 2, plan: 'Premium' }),
    viewer('u2', 'Rohan Das', { email: 'rohan@gmail.com' }),
  ],
  plans: [
    { id: 'p1', name: 'Premium', amount: 299, cycle: 'Monthly', state: 'Active', quality: '1080p', screens: 2, devices: 3 },
    { id: 'p2', name: 'Family', amount: 499, cycle: 'Monthly', state: 'Active', quality: '4K', screens: 4, devices: 6 },
  ],
  subscriptions: [subscription()],
}));
beforeEach(() => {
  backend.on('GET /admin/users/u1', () => detailOf(backend.data.users[0]));
  // As on the backend: the new plan replaces the active one.
  backend.on('POST /admin/subscriptions', ({ userId, planId }) => {
    const granted = subscription({ id: 's2', user: userId, plan: planId, planName: 'Family', paymentGateway: 'manual', granted: true, subscribedAt: '2026-12-20', expiresAt: '2027-01-19' });
    backend.data.subscriptions = [granted, ...backend.data.subscriptions.map(item => item.user === userId ? { ...item, state: 'Canceled' } : item)];
    return granted;
  });
});
const saved = id => backend.calls.filter(call => call.method === 'PATCH' && call.path === '/admin/users/' + id).map(call => call.body);

async function openUsers() {
  await openPanel('/users');
  return within(await screen.findByRole('table', { name: 'Viewer accounts' }));
}

test('lists the database viewers and blocks through the backend', async () => {
  const table = await openUsers();
  expect(screen.getByRole('heading', { name: 'Users', level: 1 })).toBeInTheDocument();
  const anaya = within(table.getByRole('row', { name: /Anaya Sharma/ }));
  expect(anaya.getByRole('cell', { name: '+91 8273243959' })).toBeInTheDocument();
  expect(table.getByRole('cell', { name: 'rohan@gmail.com' })).toBeInTheDocument();
  expect(anaya.getAllByRole('button').map(button => button.title)).toEqual(['View details', 'Edit', 'Block', 'Delete']);

  fireEvent.click(screen.getByRole('button', { name: 'Block Anaya Sharma' }));
  fireEvent.click(screen.getByRole('button', { name: 'Block account', exact: true }));
  expect(await screen.findByRole('button', { name: 'Unblock Anaya Sharma' })).toBeInTheDocument();
  expect(saved('u1')).toEqual([{ state: 'Suspended' }]);
  expect(screen.getByText('Viewer account blocked.')).toBeInTheDocument();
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
  backend.on('GET /admin/users/u1', () => { throw refusal(404, 'This viewer account was not found.'); });
  fireEvent.click(screen.getByRole('button', { name: 'View Anaya Sharma' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('This viewer account was not found.');
  backend.on('GET /admin/users/u1', () => detailOf(backend.data.users[0]));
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

  backend.on('PATCH /admin/users/u1', () => { throw refusal(409, 'This mobile number is already in use.', 'MOBILE_TAKEN'); });
  fireEvent.click(form.getByRole('button', { name: 'Save changes' }));
  expect(await form.findByRole('alert')).toHaveTextContent('This mobile number is already in use.');
  backend.on('PATCH /admin/users/u1', null);

  fireEvent.click(form.getByRole('button', { name: 'Change plan' }));
  const plan = within(screen.getByRole('dialog', { name: 'Change plan' }));
  fireEvent.change(plan.getByLabelText('Plan'), { target: { value: 'p2' } });
  fireEvent.click(plan.getByRole('button', { name: 'Save plan' }));
  await waitFor(() => expect(form.getByRole('region', { name: 'Subscription details' })).toHaveTextContent('Family'));
  expect(backend.call('POST', '/admin/subscriptions').body).toEqual({ userId: 'u1', planId: 'p2' });
  expect(form.getByLabelText('Full name')).toHaveValue('Anaya S');

  fireEvent.click(form.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(table.getByRole('row', { name: /Anaya S / })).toHaveTextContent('Family'));
  expect(saved('u1').pop()).toEqual({ name: 'Anaya S', mobile: '9876500000', countryCode: '+91', profiles: [{ id: 'kid1', type: 'Teen' }] });
  expect(screen.queryByRole('dialog', { name: 'Edit user' })).not.toBeInTheDocument();
});

test('Delete asks first, then removes the viewer', async () => {
  const table = await openUsers();
  fireEvent.click(screen.getByRole('button', { name: 'Delete Rohan Das' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Delete viewer account?' }));
  expect(dialog.getByText('rohan@gmail.com')).toBeInTheDocument();
  fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(backend.data.users).toHaveLength(2);

  fireEvent.click(screen.getByRole('button', { name: 'Delete Rohan Das' }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete account' }));
  await waitFor(() => expect(table.queryByRole('row', { name: /Rohan Das/ })).not.toBeInTheDocument());
  expect(backend.data.users.map(user => user.id)).toEqual(['u1']);
  expect(screen.getByText('Viewer account deleted.')).toBeInTheDocument();
});

test('Subscribed Users shows, extends and cancels a plan', async () => {
  await openPanel('/subscribed-users');
  const table = within(await screen.findByRole('table', { name: 'Subscription directory' }));
  const row = () => table.getByRole('row', { name: /Anaya Sharma/ });
  expect(row()).toHaveTextContent('Premium');
  fireEvent.click(within(row()).getByRole('button', { name: /^View / }));
  const details = screen.getByRole('dialog', { name: 'Subscription details' });
  expect(details).toHaveTextContent('Invoice BHY-1');
  expect(details).toHaveTextContent('₹352.82');
  fireEvent.click(within(details).getByRole('button', { name: 'Change expiry' }));
  const form = within(screen.getByRole('dialog', { name: 'Change plan expiry' }));
  fireEvent.change(form.getByLabelText(/^Plan runs until/), { target: { value: '2099-02-28' } });
  fireEvent.click(form.getByRole('button', { name: 'Save expiry' }));
  expect(await screen.findByText('Plan expiry saved.')).toBeInTheDocument();
  expect(row()).toHaveTextContent('28 Feb 2099');

  fireEvent.click(screen.getByRole('button', { name: 'Cancel plan of Anaya Sharma' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Cancel this plan?' })).getByRole('button', { name: 'Cancel plan' }));
  expect(await screen.findByText('Plan cancelled.')).toBeInTheDocument();
  expect(backend.call('PATCH', '/admin/subscriptions/s1').body).toEqual({ state: 'Canceled' });
  expect(row()).toHaveTextContent('Canceled');
});

test('Subscribed Users gives a plan to a chosen viewer', async () => {
  await openPanel('/subscribed-users');
  fireEvent.click(await screen.findByRole('button', { name: 'Give a plan' }));
  const form = within(screen.getByRole('dialog'));
  fireEvent.change(form.getByLabelText('Find a user'), { target: { value: 'rohan' } });
  expect(Array.from(form.getByLabelText('User').options, option => option.text)).toEqual(['Choose a user', 'Rohan Das · rohan@gmail.com']);
  fireEvent.change(form.getByLabelText('User'), { target: { value: 'u2' } });
  fireEvent.change(form.getByLabelText('Plan'), { target: { value: 'p2' } });
  fireEvent.click(form.getByRole('button', { name: 'Save plan' }));
  expect(await screen.findByText('Plan saved.')).toBeInTheDocument();
  expect(backend.call('POST', '/admin/subscriptions').body).toEqual({ userId: 'u2', planId: 'p2' });
});
