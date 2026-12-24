import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { randomBytes, randomUUID, webcrypto } from 'crypto';
import { TextEncoder } from 'util';
import App from './App';
import { demoSessionKey, endDemoSession, startDemoSession } from 'features/auth/demoSession';

// These tests use the demo catalog: no backend address, as in a build without one.
jest.mock('shared/api/client', () => ({ ...jest.requireActual('shared/api/client'), studioApiUrl: '' }));

beforeEach(() => { startDemoSession(); });
afterEach(() => { endDemoSession(); });

beforeAll(() => {
  globalThis.crypto ??= {};
  globalThis.crypto.randomUUID ??= randomUUID;
});
afterEach(() => window.history.replaceState(null, '', '/'));
afterEach(() => localStorage.removeItem('bhiyu-admin-titles'));
afterEach(() => localStorage.removeItem('bhiyu-admin-management-v1'));
afterEach(() => {
  localStorage.removeItem('bhiyu-admin-theme');
  localStorage.removeItem('bhiyu-admin-profile');
  delete document.documentElement.dataset.theme;
});

test('changes the desktop sidebar width only with its manual toggle', () => {
  render(<App />);
  const nav = screen.getByRole('navigation', { name: 'Workspace' });
  const rail = nav.closest('aside');
  const overview = within(nav).getByRole('link', { name: 'Overview' });
  const toggle = screen.getByRole('button', { name: 'Collapse sidebar' });
  fireEvent.pointerEnter(rail);
  fireEvent.focus(overview);
  expect(rail).toHaveClass('rail-expanded');
  expect(toggle).toHaveAttribute('aria-expanded', 'true');

  fireEvent.click(toggle);
  fireEvent.pointerLeave(rail);
  fireEvent.blur(overview);
  fireEvent.click(within(nav).getByRole('link', { name: 'Analytics' }));
  expect(rail).not.toHaveClass('rail-expanded');
  expect(screen.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute('aria-expanded', 'false');

  fireEvent.click(toggle);
  expect(rail).toHaveClass('rail-expanded');
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
});

test('opens the catalog with the selected publishing status', () => {
  render(<App />);
  fireEvent.click(within(screen.getByRole('region', { name: 'Publishing pipeline' })).getByRole('button', { name: /scheduled/i }));
  expect(screen.getByRole('combobox', { name: 'Filter by status' })).toHaveValue('Scheduled');
  expect(screen.getByText('Raag of the River')).toBeInTheDocument();
  expect(screen.queryByText('Midnight Local')).toBeNull();
});

test('opens and saves an existing title as a draft without losing catalog compatibility', async () => {
  const { unmount } = render(<App />);
  fireEvent.click(screen.getByRole('link', { name: 'Content Library', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit Midnight Local' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Display title' }), { target: { value: 'Midnight Express' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  await screen.findByRole('row', { name: /midnight express.*draft/i });
  unmount();
  render(<App />);
  expect(screen.getByRole('row', { name: /midnight express.*draft/i })).toBeInTheDocument();
});

test('publishes with a poster and thumbnail and previews the trailer', async () => {
  render(<App />);
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Workspace' })).getByRole('link', { name: 'Content Library' }));
  fireEvent.click(screen.getByRole('button', { name: /Edit Big Buck Bunny/ }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Display title' }), { target: { value: 'Updated short' } });
  fireEvent.click(screen.getByRole('button', { name: 'Video & audio', exact: true }));
  expect(screen.queryByRole('region', { name: 'Preview clip' })).not.toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Preview clip' })).not.toBeInTheDocument();
  const previewField = screen.getByRole('region', { name: 'Trailer', exact: true });
  const url = 'https://cdn.example.com/alternate.mp4';
  fireEvent.change(within(previewField).getByRole('textbox', { name: 'Trailer URL' }), { target: { value: url } });
  fireEvent.click(within(previewField).getByRole('button', { name: 'Attach link' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Preview source' }), { target: { value: 'trailer' } });
  expect(screen.getByLabelText('Trailer player')).toHaveAttribute('src', url);

  fireEvent.click(screen.getByRole('button', { name: 'Artwork', exact: true }));
  expect(screen.getByRole('region', { name: 'Poster', exact: true })).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Thumbnail', exact: true })).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: /hero banner|title logo/i })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Distribution', exact: true }));
  expect(screen.queryByRole('textbox', { name: /territories/i })).not.toBeInTheDocument();
  expect(screen.queryByText('Leave blank for worldwide availability.')).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox', { name: 'Publishing status' }), { target: { value: 'Published' } });
  fireEvent.click(screen.getByRole('button', { name: 'Publish title' }));
  await screen.findByRole('row', { name: /updated short.*published/i });
  const { assets } = JSON.parse(localStorage.getItem('bhiyu-admin-titles'))[0];
  expect(assets.trailer.url).toBe(url);
  expect(Object.keys(assets).sort()).toEqual(['main', 'poster', 'thumbnail', 'trailer']);
});

test('opens all eight management destinations from the workspace sidebar', () => {
  render(<App />);
  const sidebar = within(screen.getByRole('navigation', { name: 'Workspace' }));
  const pages = ['Categories', 'Users', 'Subscribed Users', 'Subscriptions', 'Notifications', 'Company Info', 'Help & Support', 'Settings'];
  for (const page of pages) {
    const item = sidebar.getByRole('link', { name: page, exact: true });
    fireEvent.click(item);
    expect(item).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('heading', { name: page, exact: true, level: 1 })).toBeInTheDocument();
  }
});

test('makes newly created categories available in the upload editor', async () => {
  render(<App />);
  const sidebar = within(screen.getByRole('navigation', { name: 'Workspace' }));
  fireEvent.click(sidebar.getByRole('link', { name: 'Categories' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add category' }));
  expect(screen.getByRole('dialog', { name: 'New category' })).toBeInTheDocument();
  const dialog = within(screen.getByRole('dialog', { name: 'New category' }));
  const visibility = dialog.getByRole('combobox', { name: 'App visibility' });
  const contentSource = dialog.getByRole('combobox', { name: 'Content source' });
  for (const dropdown of [visibility, contentSource]) {
    expect(dropdown.parentElement).toHaveClass('select-control');
    expect(dropdown.parentElement.querySelectorAll('svg')).toHaveLength(1);
  }
  fireEvent.change(contentSource, { target: { value: 'manual' } });
  expect(contentSource).toHaveValue('manual');
  fireEvent.change(contentSource, { target: { value: 'automatic' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Category name' }), { target: { value: 'Independent Cinema' } });
  expect(screen.getByRole('textbox', { name: 'URL slug' })).toHaveValue('independent-cinema');
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByRole('row', { name: /independent cinema.*visible/i })).toBeInTheDocument();
  fireEvent.click(sidebar.getByRole('link', { name: 'Upload content' }));
  expect(within(screen.getByRole('combobox', { name: 'Browse category' })).getByRole('option', { name: 'Independent Cinema' })).toBeInTheDocument();
});

test('requires policy copy before publication and persists the approved edit', async () => {
  const { unmount } = render(<App />);
  function showAppPages() {
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Workspace' })).getByRole('link', { name: 'Company Info' }));
    fireEvent.click(screen.getByRole('button', { name: 'App pages' }));
  }
  showAppPages();
  fireEvent.click(screen.getByRole('button', { name: 'Edit Privacy Policy' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Page content' }), { target: { value: '' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Visibility' }), { target: { value: 'Published' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(screen.getByRole('alert')).toHaveTextContent('add the approved copy');
  fireEvent.change(screen.getByRole('textbox', { name: 'Page content' }), { target: { value: 'Test policy text.' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Save changes' }));
  await screen.findByRole('row', { name: /privacy policy.*published/i });
  unmount();
  render(<App />);
  showAppPages();
  expect(screen.getByRole('row', { name: /privacy policy.*published/i })).toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox', { name: 'Page to preview' }), { target: { value: 'privacy' } });
  expect(screen.getByText('Test policy text.')).toBeInTheDocument();
});

test('toggles the admin theme and restores the choice after remount', () => {
  const { unmount } = render(<App />);
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  expect(screen.getByRole('switch', { name: 'Light theme' })).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(screen.getByRole('switch', { name: 'Light theme' }));
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  expect(screen.getByRole('switch', { name: 'Light theme' })).toHaveAttribute('aria-checked', 'false');
  unmount();
  render(<App />);
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  fireEvent.click(screen.getByRole('switch', { name: 'Light theme' }));
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');
});

test('updates local admin credentials and requires the current password', async () => {
  const priorSubtle = Object.getOwnPropertyDescriptor(globalThis.crypto, 'subtle');
  const priorEncoder = globalThis.TextEncoder;
  const priorRandom = Object.getOwnPropertyDescriptor(globalThis.crypto, 'getRandomValues');
  Object.defineProperty(globalThis.crypto, 'getRandomValues', { configurable: true, value: array => { array.set(randomBytes(array.length)); return array; } });
  Object.defineProperty(globalThis.crypto, 'subtle', { configurable: true, value: {
    importKey: (format, data, ...args) => webcrypto.subtle.importKey(format, Buffer.from(data), ...args),
    deriveBits: (algorithm, ...args) => webcrypto.subtle.deriveBits({ ...algorithm, salt: Buffer.from(algorithm.salt) }, ...args),
  } });
  globalThis.TextEncoder = TextEncoder;
  try {
    render(<App />);
    fireEvent.click(screen.getByRole('link', { name: 'Profile', exact: true }));
    const email = screen.getByRole('textbox', { name: 'Admin email' });
    expect(email).toHaveValue('admin@gmail.com');
    expect(screen.queryByText('Workspace identity')).not.toBeInTheDocument();
    fireEvent.change(email, { target: { value: 'updated@example.com' } });
    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'wrong-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save sign-in details' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('current password is incorrect');
    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: '123456' } });
    fireEvent.change(screen.getByLabelText('New password', { exact: true }), { target: { value: 'demo-test-password' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'demo-test-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save sign-in details' }));
    expect(await screen.findByText('Admin sign-in details saved.')).toBeInTheDocument();
    expect(localStorage.getItem('bhiyu-local-demo-credentials')).not.toContain('demo-test-password');
    fireEvent.click(screen.getByRole('button', { name: 'Open your profile' }));
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Email address' }), { target: { value: 'updated@example.com' } });
    expect(screen.queryByRole('button', { name: 'Fill demo credentials' })).not.toBeInTheDocument();
    const password = screen.getByLabelText('Password', { selector: 'input' });
    fireEvent.change(password, { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('does not match');
    fireEvent.change(password, { target: { value: 'demo-test-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('navigation', { name: 'Workspace' })).toBeInTheDocument();
  } finally {
    if (priorSubtle) Object.defineProperty(globalThis.crypto, 'subtle', priorSubtle);
    else delete globalThis.crypto.subtle;
    if (priorRandom) Object.defineProperty(globalThis.crypto, 'getRandomValues', priorRandom);
    else delete globalThis.crypto.getRandomValues;
    globalThis.TextEncoder = priorEncoder;
    localStorage.removeItem('bhiyu-local-demo-credentials');
    endDemoSession();
    window.history.replaceState(null, '', '/');
  }
});

test('syncs the chart period with the dashboard without changing catalog totals', () => {
  render(<App />);
  const nav = within(screen.getByRole('navigation', { name: 'Workspace' }));
  expect(screen.queryByRole('combobox', { name: 'Inspect sample' })).not.toBeInTheDocument();
  fireEvent.click(nav.getByRole('link', { name: 'Analytics' }));

  expect(screen.queryByText('Demo data')).not.toBeInTheDocument();
  const trend = within(screen.getByRole('region', { name: 'Viewing activity' }));
  expect(trend.queryByRole('combobox', { name: 'Inspect sample' })).not.toBeInTheDocument();
  const chartPeriod = trend.getByRole('combobox', { name: 'Viewing activity period' });
  expect(Array.from(chartPeriod.options, option => option.value)).toEqual(['Day', 'Week', 'Month', 'Year', 'All']);
  expect(chartPeriod).toHaveValue('Month');
  fireEvent.click(trend.getByRole('button', { name: 'Line' }));
  expect(trend.getByRole('button', { name: 'Line' })).toHaveAttribute('aria-pressed', 'true');

  const catalog = screen.getByRole('region', { name: 'Catalog mix' });
  const before = catalog.textContent;
  const genres = within(catalog).getByRole('region', { name: 'Catalog by genre' });
  expect(within(genres).getByRole('progressbar', { name: 'Adventure share of catalog' })).toHaveAttribute('value', '1');
  const access = screen.getByRole('region', { name: 'Access tier distribution' });
  expect(within(access).getByText('Subscription')).toBeInTheDocument();
  expect(access.querySelectorAll('circle[stroke-dasharray]').length).toBeGreaterThan(1);
  expect(within(catalog).getByRole('region', { name: 'Publishing status' })).toBeInTheDocument();
  expect(within(catalog).getByRole('region', { name: 'Catalog languages' })).toBeInTheDocument();
  const accessBefore = access.textContent;
  fireEvent.change(chartPeriod, { target: { value: 'Week' } });
  expect(trend.getByText('Last 7 days')).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Reporting period' })).toHaveValue('Week');
  expect(catalog.textContent).toBe(before);
  expect(access.textContent).toBe(accessBefore);
});

test('removes Audience from navigation and workspace search while keeping Analytics', () => {
  render(<App />);
  const nav = within(screen.getByRole('navigation', { name: 'Workspace' }));
  expect(nav.queryByRole('link', { name: 'Audience', exact: true })).not.toBeInTheDocument();
  fireEvent.click(nav.getByRole('link', { name: 'Analytics' }));
  expect(screen.getByRole('heading', { name: 'Analytics' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Catalog by genre' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Search workspace' }));
  const search = within(screen.getByRole('search', { name: 'Workspace search' }));
  fireEvent.change(search.getByRole('textbox', { name: 'Search pages or catalog titles' }), { target: { value: 'Audience' } });
  expect(search.getByText('No matching pages.')).toBeInTheDocument();
  expect(search.queryByRole('button', { name: 'Audience', exact: true })).not.toBeInTheDocument();
});

test('filters catalog by type and opens quick preview modal into studio editor', () => {
  render(<App />);
  fireEvent.click(screen.getByRole('link', { name: 'Content Library', exact: true }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Filter by type' }), { target: { value: 'Series' } });
  expect(screen.getByText('The Monsoon Files')).toBeInTheDocument();
  expect(screen.queryByText('Beyond the Dunes')).toBeNull();

  fireEvent.change(screen.getByRole('textbox', { name: 'Search titles' }), { target: { value: 'nonexistent-xyz' } });
  expect(screen.getByText('No titles match your filters.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  expect(screen.getByText('Beyond the Dunes')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Preview Flower · MP4 demo' }));
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByRole('heading', { name: 'Flower · MP4 demo' })).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Open in studio' }));
  expect(screen.getByRole('heading', { name: 'Edit title' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back to details' }));
  expect(screen.getByRole('heading', { name: 'Details', level: 2 })).toBeInTheDocument();
});

test('opens standalone app features from the workspace navigation', () => {
  render(<App />);
  const workspace = within(screen.getByRole('navigation', { name: 'Workspace' }));
  for (const page of ['Google AdMob', 'Push Notifications', 'Legal Policies', 'Subscriptions', 'Banners', 'Avatars']) {
    fireEvent.click(workspace.getByRole('link', { name: page, exact: true }));
    expect(screen.getByRole('heading', { name: page, exact: true })).toBeInTheDocument();
  }
});

test('keeps policy editing and download entitlements connected to the existing data', async () => {
  render(<App />);
  const workspace = within(screen.getByRole('navigation', { name: 'Workspace' }));
  fireEvent.click(workspace.getByRole('link', { name: 'Legal Policies' }));
  const policies = within(screen.getByRole('table', { name: 'Policy documents' }));
  expect(policies.getByText('Privacy Policy')).toBeInTheDocument();
  expect(policies.queryByText('About Nexuno')).not.toBeInTheDocument();
  fireEvent.click(workspace.getByRole('link', { name: 'Subscriptions' }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit Basic plan' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Offline downloads' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit subscription plan' })).not.toBeInTheDocument());
  const basic = screen.getByRole('heading', { name: 'Basic' }).closest('article');
  expect(within(basic).getByText('Offline downloads')).toBeInTheDocument();
});

test('summarizes admin operations on Overview and links to workspace pages', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: 'Overview', exact: true })).toBeInTheDocument();
  expect(screen.queryByText('Workspace summary')).not.toBeInTheDocument();
  expect(screen.queryByText('Demo data')).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Manage your workspace' })).not.toBeInTheDocument();
  expect(screen.queryByText('Track streaming performance, review pending work, and see recent catalog updates.')).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Performance snapshot' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'View analytics' })).not.toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Viewing activity' })).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Publishing pipeline' })).toBeInTheDocument();
  expect(within(screen.getByRole('navigation', { name: 'Workspace' })).getByRole('link', { name: 'Google AdMob' })).toBeInTheDocument();
  const queue = within(screen.getByRole('region', { name: 'Needs attention' }));
  fireEvent.click(queue.getByRole('button', { name: /draft titles/i }));
  expect(screen.getByRole('combobox', { name: 'Filter by status' })).toHaveValue('Draft');
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Workspace' })).getByRole('link', { name: 'Overview', exact: true }));
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Workspace' })).getByRole('link', { name: 'Analytics', exact: true }));
  expect(screen.getByRole('heading', { name: 'Analytics', exact: true })).toBeInTheDocument();
});

test('offers five reporting periods and refreshes the demo report on both pages', () => {
  render(<App />);
  const period = screen.getByRole('combobox', { name: 'Reporting period' });
  expect(Array.from(period.options, option => option.text)).toEqual(['Day', 'Week', 'Month', 'Year', 'All']);
  expect(period).toHaveValue('Month');
  for (const [value, description] of [['Day', 'Last 24 hours'], ['Week', 'Last 7 days'], ['Month', 'Last 30 days'], ['Year', 'Last 365 days'], ['All', 'All time']]) {
    fireEvent.change(period, { target: { value } });
    expect(screen.getByRole('region', { name: 'Viewing activity' })).toHaveTextContent(description);
  }
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Workspace' })).getByRole('link', { name: 'Analytics', exact: true }));
  expect(screen.getByRole('combobox', { name: 'Reporting period' })).toHaveValue('All');
  expect(screen.getByRole('region', { name: 'Viewing activity' })).toHaveTextContent('All time');
});

test('shows catalog-wide totals and uses summary cards to filter the Content Library', () => {
  render(<App />);
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Workspace' })).getByRole('link', { name: 'Content Library' }));
  const totals = within(screen.getByRole('group', { name: 'Catalog totals' }));
  expect(totals.getByRole('button', { name: 'Total catalog: 6 titles' })).toHaveAttribute('aria-pressed', 'true');
  expect(totals.getByRole('button', { name: 'Published: 4 titles' })).toBeInTheDocument();
  fireEvent.click(totals.getByRole('button', { name: 'Drafts: 1 title' }));
  expect(screen.getByRole('combobox', { name: 'Filter by status' })).toHaveValue('Draft');
  expect(screen.getByText('Showing 1 of 6 titles')).toBeInTheDocument();
  expect(screen.getByText('Midnight Local')).toBeInTheDocument();
  fireEvent.click(totals.getByRole('button', { name: 'Total catalog: 6 titles' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Sort titles' }), { target: { value: 'oldest' } });
  expect(within(screen.getByRole('table')).getAllByRole('row')[1]).toHaveTextContent('Midnight Local');
});

test('charts recorded users and paid revenue without the removed breakdowns', () => {
  render(<App />);
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Workspace' })).getByRole('link', { name: 'Analytics' }));
  const signups = within(screen.getByRole('region', { name: 'New user sign-ups' }));
  const revenue = within(screen.getByRole('region', { name: 'Paid revenue' }));
  expect(screen.queryByRole('region', { name: 'Active subscriptions by plan' })).not.toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Payment outcomes' })).not.toBeInTheDocument();
  expect(signups.getByText('3')).toBeInTheDocument();
  expect(revenue.getByText('Recorded in this period').previousElementSibling).toHaveTextContent('748');
  fireEvent.change(screen.getByRole('combobox', { name: 'Viewing activity period' }), { target: { value: 'Day' } });
  expect(signups.getByText('No new accounts recorded for this period.')).toBeInTheDocument();
  expect(revenue.getByText('No paid amounts recorded for this period.')).toBeInTheDocument();
});

test('views title details and only deletes a catalog title after confirmation, including after reload', async () => {
  const { unmount } = render(<App />);
  const openCatalog = () => fireEvent.click(within(screen.getByRole('navigation', { name: 'Workspace' })).getByRole('link', { name: 'Content Library' }));
  const name = /Big Buck Bunny/;
  openCatalog();
  fireEvent.click(screen.getByRole('button', { name: /View Big Buck Bunny/ }));
  const details = screen.getByRole('dialog', { name });
  expect(within(details).getByText('English')).toBeInTheDocument();
  fireEvent.click(within(details).getByRole('button', { name: 'Close', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: /Delete Big Buck Bunny/ }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
  expect(screen.getByRole('button', { name: /Preview Big Buck Bunny/ })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Preview Beyond the Dunes' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: /Delete Big Buck Bunny/ }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete title' }));
  await waitFor(() => expect(screen.queryByRole('row', { name })).not.toBeInTheDocument());
  expect(screen.getByRole('button', { name: 'Total catalog: 5 titles' })).toBeInTheDocument();
  unmount();
  render(<App />);
  openCatalog();
  expect(screen.queryByRole('row', { name })).not.toBeInTheDocument();
});

test('organizes uploads into steps and offers only file upload or link', () => {
  render(<App />);
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Workspace' })).getByRole('link', { name: 'Upload content' }));
  expect(screen.queryByRole('heading', { name: 'Release checklist' })).not.toBeInTheDocument();
  expect(screen.queryByRole('complementary', { name: 'Upload summary' })).not.toBeInTheDocument();
  expect(screen.queryByText('App card preview')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Load demo title' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('textbox', { name: 'Display title' }), { target: { value: 'My short' } });
  expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Continue to video & audio' }));
  expect(screen.getByRole('heading', { name: 'Video & audio', level: 2 })).toHaveFocus();
  expect(screen.getByRole('region', { name: 'Playback preview' })).toBeInTheDocument();
  const main = within(screen.getByRole('region', { name: 'Main video', exact: true }));
  const sources = within(main.getByRole('group', { name: 'Main video source' }));
  expect(sources.getAllByRole('button').map(button => button.textContent)).toEqual(['Upload file', 'Use link']);
  fireEvent.change(main.getByLabelText('Main video file'), { target: { files: [new File(['video'], 'short.mp4', { type: 'video/mp4' })] } });
  expect(main.getByRole('status')).toHaveTextContent('short.mp4');
  fireEvent.click(sources.getByRole('button', { name: 'Use link' }));
  fireEvent.change(main.getByRole('textbox', { name: 'Main video URL' }), { target: { value: 'https://cdn.example.com/short.mp4' } });
  fireEvent.click(main.getByRole('button', { name: 'Attach link' }));
  expect(main.getByRole('status')).toHaveTextContent('Link attached');
  fireEvent.click(screen.getByRole('button', { name: 'Back to details' }));
  expect(screen.getByRole('textbox', { name: 'Display title' })).toHaveValue('My short');
});

test('validates local sign-in and returns to login after profile logout', async () => {
  endDemoSession();
  window.history.replaceState(null, '', '/login');
  try {
    const { unmount } = render(<App />);
    expect(screen.getByText('Panel', { exact: true }).closest('.studio-login__brand')).toHaveTextContent('Nexuno Studio Panel');
    expect(screen.getByRole('heading', { name: 'Sign in to Studio' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Workspace' })).not.toBeInTheDocument();
    const email = screen.getByRole('textbox', { name: 'Email address' });
    const password = screen.getByLabelText('Password', { selector: 'input' });
    fireEvent.change(email, { target: { value: '' } });
    fireEvent.change(password, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Fill demo credentials' }));
    expect(email).toHaveValue('admin@gmail.com');
    expect(password).toHaveValue('123456');
    expect(password).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: 'Sign in' })).toHaveFocus();
    fireEvent.change(email, { target: { value: 'admin@gmail.com' } });
    fireEvent.change(password, { target: { value: 'wrong-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(password).toHaveAttribute('type', 'text');
    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(password).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('does not match');
    expect(password).toHaveFocus();
    fireEvent.change(password, { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('navigation', { name: 'Workspace' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
    fireEvent.click(screen.getByRole('button', { name: 'Open your profile' }));
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    expect(window.location.pathname).toBe('/login');
    expect(screen.getByRole('heading', { name: 'Sign in to Studio' })).toBeInTheDocument();
    unmount();
    window.history.replaceState(null, '', '/');
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Sign in to Studio' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
  } finally {
    endDemoSession();
    window.history.replaceState(null, '', '/');
  }
});

test('shows compact admin activity by event type and in the toolbar inbox', () => {
  window.history.replaceState(null, '', '/notifications');
  render(<App />);
  expect(screen.queryByRole('button', { name: 'New notification' })).not.toBeInTheDocument();
  const table = within(screen.getByRole('table', { name: 'Admin activity' }));
  expect(table.getByRole('button', { name: 'View details: Viewer signed in / Anaya Sharma' })).toBeInTheDocument();
  expect(table.getByRole('button', { name: 'View details: Account created / Anaya Sharma' })).toBeInTheDocument();
  expect(table.queryByText('New movie released')).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox', { name: 'Filter event type' }), { target: { value: 'Subscription' } });
  expect(table.getByRole('button', { name: 'View details: Plan assigned / Anaya Sharma' })).toBeInTheDocument();
  expect(table.getByText('Expires 26 Dec 2026')).toBeInTheDocument();
  expect(table.queryByRole('button', { name: 'View details: Account created / Anaya Sharma' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox', { name: 'Filter event type' }), { target: { value: 'Payment failed' } });
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search admin activity' }), { target: { value: 'meera@example.test' } });
  fireEvent.click(table.getByRole('button', { name: 'View details: Payment failed / Meera Patil' }));
  const details = within(screen.getByRole('dialog', { name: 'Payment failed' }));
  expect(details.getByText('txn_demo_103')).toBeInTheDocument();
  fireEvent.click(details.getByRole('button', { name: 'Close', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'View notifications' }));
  const toolbar = within(screen.getByRole('region', { name: 'Notifications', exact: true }));
  expect(toolbar.getByText('Anaya Sharma signed in')).toBeInTheDocument();
});

test('opens real admin page links from workspace search and follows browser Back and Forward', async () => {
  render(<App />);
  const nav = within(screen.getByRole('navigation', { name: 'Workspace' }));
  expect(nav.getByRole('link', { name: 'Analytics' })).toHaveAttribute('href', '/analytics');
  expect(nav.getByRole('link', { name: 'Upload content' })).toHaveAttribute('href', '/upload-content');
  fireEvent.click(nav.getByRole('link', { name: 'Analytics' }));
  expect(window.location.pathname).toBe('/analytics');
  fireEvent.click(screen.getByRole('button', { name: 'Search workspace' }));
  const search = within(screen.getByRole('search', { name: 'Workspace search' }));
  fireEvent.change(search.getByRole('textbox'), { target: { value: 'privacy' } });
  const result = search.getByRole('link', { name: 'Legal Policies' });
  expect(result).toHaveAttribute('href', '/legal-policies');
  fireEvent.click(result);
  expect(screen.getByRole('heading', { name: 'Legal Policies', exact: true })).toBeVisible();
  window.history.back();
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Analytics', exact: true })).toBeVisible());
  expect(nav.getByRole('link', { name: 'Analytics' })).toHaveAttribute('aria-current', 'page');
  window.history.forward();
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Legal Policies', exact: true })).toBeVisible());
});

test('restores the page and catalog search directly from the URL', () => {
  window.history.replaceState(null, '', '/content-library?q=Flower');
  const first = render(<App />);
  expect(screen.getByRole('heading', { name: 'Content Library', exact: true })).toBeVisible();
  expect(screen.getByRole('textbox', { name: 'Search titles' })).toHaveValue('Flower');
  first.unmount();
  window.history.replaceState(null, '', '/upload-content');
  render(<App />);
  expect(screen.getByRole('link', { name: 'Upload content' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('textbox', { name: 'Display title' })).toBeInTheDocument();
});


test('requires sign-in for direct links and returns to the requested admin page', async () => {
  endDemoSession();
  window.history.replaceState(null, '', '/settings');
  window.history.pushState(null, '', '/analytics');
  const first = render(<App />);
  expect(window.location.pathname).toBe('/login');
  expect(screen.queryByRole('navigation', { name: 'Workspace' })).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Analytics', exact: true })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(await screen.findByRole('heading', { name: 'Analytics', exact: true })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/analytics');
  first.unmount();
  render(<App />);
  expect(screen.getByRole('heading', { name: 'Analytics', exact: true })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Open your profile' }));
  const popover = within(screen.getByRole('region', { name: 'Admin profile' }));
  expect(popover.getByText('admin@gmail.com')).toBeInTheDocument();
  fireEvent.click(popover.getByRole('button', { name: 'Log out' }));
  expect(window.location.pathname).toBe('/login');
  window.history.back();
  await waitFor(() => expect(window.history.state?.returnTo).toBe('/settings'));
  expect(window.location.pathname).toBe('/login');
  expect(screen.queryByRole('navigation', { name: 'Workspace' })).not.toBeInTheDocument();
});

test('does not open the workspace with an expired demo session', () => {
  localStorage.setItem(demoSessionKey, String(Date.now() - 1000));
  window.history.replaceState(null, '', '/push-notifications/records');
  render(<App />);
  expect(window.location.pathname).toBe('/login');
  expect(screen.getByRole('heading', { name: 'Sign in to Studio' })).toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'Workspace' })).not.toBeInTheDocument();
});

test('saves category priority across reloads and saves curated titles without moving them', async () => {
  const first = render(<App />);
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Workspace' })).getByRole('link', { name: 'Categories', exact: true }));
  const categoryTable = () => within(screen.getByRole('table', { name: 'Browse categories' }));
  const firstCategory = () => categoryTable().getAllByRole('rowheader')[0];
  expect(firstCategory()).toHaveTextContent('Movies');
  fireEvent.click(screen.getByRole('button', { name: 'Move Web Series up' }));
  expect(firstCategory()).toHaveTextContent('Web Series');
  fireEvent.click(screen.getByRole('button', { name: 'Save order' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Save order' })).not.toBeInTheDocument());

  fireEvent.click(screen.getByRole('button', { name: 'Arrange titles in Originals' }));
  fireEvent.click(screen.getByRole('checkbox', { name: /Beyond the Dunes/ }));
  fireEvent.click(screen.getByRole('checkbox', { name: /Midnight Local/ }));
  fireEvent.click(screen.getByRole('button', { name: /Priority 2/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Move Midnight Local up' }));
  expect(screen.getByText('Midnight Local', { exact: true }).closest('li')).toHaveTextContent('1. Midnight Local');
  fireEvent.click(screen.getByRole('button', { name: 'Save title order' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Arrange titles' })).not.toBeInTheDocument());
  first.unmount();
  render(<App />);
  expect(firstCategory()).toHaveTextContent('Web Series');
  const originals = categoryTable().getByRole('row', { name: /Originals/i });
  expect(originals).toHaveTextContent('Curated');
  expect(within(originals).getByRole('cell', { name: '1' })).toBeInTheDocument();
  fireEvent.click(within(originals).getByRole('button', { name: 'Arrange titles in Originals' }));
  expect(screen.getByText('Midnight Local', { exact: true }).closest('li')).toHaveTextContent('1. Midnight Local');
  expect(screen.getByRole('button', { name: 'Remove Beyond the Dunes from category' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Remove Midnight Local from category' })).toBeInTheDocument();
});

test.each([['Payment Gateway', '/payment-gateway'], ['Watchlist', '/watchlist'], ['Downloads', '/downloads']])('removes the %s page, URL and search entry', (name, path) => {
  window.history.replaceState(null, '', path);
  render(<App />);
  expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  expect(within(screen.getByRole('navigation', { name: 'Workspace' })).queryByRole('link', { name, exact: true })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Search workspace' }));
  const search = within(screen.getByRole('search', { name: 'Workspace search' }));
  fireEvent.change(search.getByRole('textbox'), { target: { value: name } });
  expect(search.getByText('No matching pages.')).toBeInTheDocument();
});

test.each(['/subscriptions', '/subscriber-plans'])('opens the renamed Subscriptions page from %s', path => {
  window.history.replaceState(null, '', path);
  render(<App />);
  expect(screen.getByRole('heading', { name: 'Subscriptions', exact: true, level: 1 })).toBeInTheDocument();
  const nav = within(screen.getByRole('navigation', { name: 'Workspace' }));
  expect(nav.getByRole('link', { name: 'Subscriptions', exact: true })).toHaveAttribute('href', '/subscriptions');
  expect(nav.getByRole('link', { name: 'Subscribed Users', exact: true })).toBeInTheDocument();
});

test('creates a plan from the compact modal and explains incompatible limits', async () => {
  window.history.replaceState(null, '', '/subscriptions');
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Add plan' }));
  const dialog = screen.getByRole('dialog', { name: 'Create subscription plan' });
  expect(dialog).toHaveClass('plan-editor-dialog');
  const editor = within(dialog);
  const scrollArea = editor.getByRole('region', { name: 'Plan form fields' });
  expect(scrollArea).toHaveAttribute('tabindex', '0');
  expect(within(scrollArea).getByRole('checkbox', { name: 'Kids profiles' })).toBeInTheDocument();
  expect(scrollArea).not.toContainElement(editor.getByRole('button', { name: 'Create plan' }));
  expect(editor.getByRole('region', { name: 'Included features' })).toBeInTheDocument();
  fireEvent.click(editor.getByRole('button', { name: '4K streaming' }));
  expect(editor.getByRole('combobox', { name: 'Max streaming quality' })).toHaveValue('4K');
  fireEvent.click(editor.getByRole('checkbox', { name: 'Mark as popular plan' }));
  fireEvent.change(editor.getByRole('textbox', { name: 'Plan name' }), { target: { value: 'Annual plan' } });
  fireEvent.change(editor.getByRole('textbox', { name: 'App description' }), { target: { value: 'A yearly option.' } });
  fireEvent.change(editor.getByRole('spinbutton', { name: 'Price in INR' }), { target: { value: '599' } });
  fireEvent.change(editor.getByRole('combobox', { name: 'Billing interval' }), { target: { value: 'Yearly' } });
  expect(editor.getByLabelText('Plan price preview')).toHaveTextContent(/599 \/ year/);
  fireEvent.change(editor.getByRole('spinbutton', { name: 'Simultaneous screens' }), { target: { value: '2' } });
  fireEvent.click(editor.getByRole('button', { name: 'Create plan' }));
  expect(await editor.findByRole('alert')).toHaveTextContent('Registered devices must be at least');
  fireEvent.change(editor.getByRole('spinbutton', { name: 'Registered devices' }), { target: { value: '3' } });
  fireEvent.click(editor.getByRole('button', { name: 'Create plan' }));
  const card = (await screen.findByRole('heading', { name: 'Annual plan' })).closest('article');
  expect(card).toHaveTextContent('3 registered devices');
  expect(card).toHaveTextContent('Popular');
});
