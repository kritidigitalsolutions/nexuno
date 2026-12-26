import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { admin, backendForEachTest, openPanel, password, refusal } from 'testing/studioBackend';
import App from './App';
import { navigation } from './navigation';

const backend = backendForEachTest();
const pageNames = navigation.flatMap(group => group.pages.map(([name]) => name));
const sidebar = () => within(screen.getByRole('navigation', { name: 'Workspace' }));

async function signIn(secret) {
  fireEvent.change(await screen.findByLabelText('Email address'), { target: { value: ` ${admin.email}` } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: secret } });
  fireEvent.click(screen.getByRole('button', { name: /^Sign in/ }));
}

test('starts empty, refuses a wrong password and then opens the page asked for', async () => {
  backend.signedIn = false;
  window.history.replaceState(null, '', '/categories');
  render(<App />);
  expect(await screen.findByRole('heading', { name: 'Sign in to Studio' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/login');
  expect(screen.queryByRole('navigation', { name: 'Workspace' })).not.toBeInTheDocument();
  expect(backend.calls.map(call => call.path)).toEqual(['/admin/auth/me']);
  expect(screen.getByLabelText('Email address')).toHaveValue('');
  expect(screen.getByLabelText('Password')).toHaveValue('');
  expect(document.body).not.toHaveTextContent(/demo/i);

  await signIn('wrong');
  expect(await screen.findByRole('alert')).toHaveTextContent('does not match');
  expect(screen.getByLabelText('Password')).toHaveFocus();
  backend.on('POST /admin/auth/login', () => { throw refusal(429, 'Too many failed sign-in attempts. Try again in 15 minutes.', 'ADMIN_LOCKED'); });
  await signIn('wrong');
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Try again in 15 minutes'));
  backend.on('POST /admin/auth/login', null);

  await signIn(password);
  expect(await screen.findByRole('heading', { name: 'Categories', level: 1 })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/categories');
  expect(backend.calls.every(call => call.credentials === 'include')).toBe(true);
  expect(JSON.stringify({ ...localStorage })).not.toContain('secret-token');
});

test('one sign-in opens every page', async () => {
  backend.signedIn = false;
  render(<App />);
  await signIn(password);
  await screen.findByRole('navigation', { name: 'Workspace' });
  for (const name of pageNames) {
    fireEvent.click(sidebar().getByRole('link', { name, exact: true }));
    expect(await screen.findByRole('heading', { name, exact: true, level: 1 })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/^Loading/)).not.toBeInTheDocument());
    expect(screen.queryByRole('heading', { name: /sign in|not connected|could not load/i })).not.toBeInTheDocument();
    expect(document.querySelectorAll('input[type="password"]')).toHaveLength(name === 'Profile' ? 3 : 0);
  }
  expect(backend.calls.filter(call => call.path === '/admin/auth/login')).toHaveLength(1);
});

test('shows and hides the typed password', async () => {
  backend.signedIn = false;
  render(<App />);
  const field = await screen.findByLabelText('Password');
  fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
  expect(field).toHaveAttribute('type', 'text');
  fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
  expect(field).toHaveAttribute('type', 'password');
});

test('returns to the sign-in page when the session ends, and back to the same page afterwards', async () => {
  await openPanel('/banners');
  await screen.findByText(/No banners yet/);
  backend.signedIn = false;
  fireEvent.click(sidebar().getByRole('link', { name: 'Avatars' }));
  expect(await screen.findByText('Your session has ended. Sign in again to continue.')).toBeInTheDocument();
  expect(window.location.pathname).toBe('/login');
  expect(screen.queryByRole('navigation', { name: 'Workspace' })).not.toBeInTheDocument();
  await signIn(password);
  expect(await screen.findByRole('heading', { name: 'Avatars', level: 1 })).toBeInTheDocument();
});

test('changes the name and password, then signs out on the backend; Back stays outside', async () => {
  await openPanel('/settings');
  fireEvent.click(sidebar().getByRole('link', { name: 'Profile' }));
  expect(screen.getByLabelText('Admin email')).toHaveValue(admin.email);
  const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  type('Name', 'New Owner');
  type('New password', 'another-password');
  type('Confirm new password', 'other-password');
  type('Current password', 'wrong');
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
  save();
  expect(await screen.findByRole('alert')).toHaveTextContent('The new passwords do not match.');
  type('Confirm new password', 'another-password');
  save();
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('The current password is incorrect.'));
  type('Current password', password);
  save();
  expect(await screen.findByText('Profile saved.')).toBeInTheDocument();
  expect(backend.call('PUT', '/admin/auth/credentials').body).toEqual({
    name: 'New Owner', email: admin.email, currentPassword: password, newPassword: 'another-password', confirmPassword: 'another-password',
  });

  fireEvent.click(screen.getByRole('button', { name: 'Open your profile' }));
  const popover = within(screen.getByRole('region', { name: 'Admin profile' }));
  expect(popover.getByText('New Owner')).toBeInTheDocument();
  expect(popover.getByText(admin.email)).toBeInTheDocument();
  fireEvent.click(popover.getByRole('button', { name: 'Log out' }));
  expect(await screen.findByRole('heading', { name: 'Sign in to Studio' })).toBeInTheDocument();
  expect(backend.signedIn).toBe(false);
  window.history.back();
  await waitFor(() => expect(window.history.state?.returnTo).toBe('/settings'));
  expect(window.location.pathname).toBe('/login');
  expect(screen.queryByRole('navigation', { name: 'Workspace' })).not.toBeInTheDocument();
});

test('says why when the backend is down', async () => {
  backend.down = true;
  render(<App />);
  expect(await screen.findByText(/backend is unreachable/i)).toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'Workspace' })).not.toBeInTheDocument();
});
