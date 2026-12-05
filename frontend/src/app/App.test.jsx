import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { randomUUID } from 'crypto';
import App from './App';

beforeAll(() => {
  globalThis.crypto ??= {};
  globalThis.crypto.randomUUID ??= randomUUID;
});
afterEach(() => localStorage.removeItem('bhiyu-admin-titles'));
afterEach(() => localStorage.removeItem('bhiyu-admin-management-v1'));
afterEach(() => {
  localStorage.removeItem('bhiyu-admin-theme');
  localStorage.removeItem('bhiyu-admin-profile');
  delete document.documentElement.dataset.theme;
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
  fireEvent.click(screen.getByRole('button', { name: 'Content Library', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit Midnight Local' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Display title' }), { target: { value: 'Midnight Express' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  await screen.findByRole('row', { name: /midnight express.*draft/i });
  unmount();
  render(<App />);
  expect(screen.getByRole('row', { name: /midnight express.*draft/i })).toBeInTheDocument();
});

test('loads demo assets, attaches a new preview source, and publishes the title', async () => {
  render(<App />);
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Workspace' })).getByRole('button', { name: 'Upload content' }));
  fireEvent.click(screen.getByRole('button', { name: 'Load demo title' }));
  const previewField = screen.getByRole('region', { name: 'Preview clip', exact: true });
  const url = 'https://cdn.example.com/alternate.mp4';
  fireEvent.change(within(previewField).getByRole('textbox', { name: 'Preview clip URL' }), { target: { value: url } });
  fireEvent.click(within(previewField).getByRole('button', { name: 'Attach link' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Preview source' }), { target: { value: 'preview' } });
  expect(screen.getByLabelText('Preview clip player')).toHaveAttribute('src', url);

  fireEvent.click(screen.getByRole('button', { name: 'Distribution', exact: true }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Publishing status' }), { target: { value: 'Published' } });
  fireEvent.click(screen.getByRole('button', { name: 'Publish title' }));
  await waitFor(() => {
    const rows = screen.getAllByRole('row', { name: /big buck bunny.*published/i });
    expect(rows).toHaveLength(2);
  });
  expect(JSON.parse(localStorage.getItem('bhiyu-admin-titles'))[0].assets.preview.url).toBe(url);
});

test('opens all nine management destinations from the workspace sidebar', () => {
  render(<App />);
  const sidebar = within(screen.getByRole('navigation', { name: 'Workspace' }));
  const pages = ['Categories', 'Users', 'Subscribed Users', 'Plans', 'Payment Gateway', 'Notifications', 'Company Info', 'Help & Support', 'Settings'];
  for (const page of pages) {
    const item = sidebar.getByRole('button', { name: page, exact: true });
    fireEvent.click(item);
    expect(item).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('heading', { name: page, exact: true, level: 1 })).toBeInTheDocument();
  }
});

test('makes newly created categories available in the upload editor', async () => {
  render(<App />);
  const sidebar = within(screen.getByRole('navigation', { name: 'Workspace' }));
  fireEvent.click(sidebar.getByRole('button', { name: 'Categories' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add category' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Category name' }), { target: { value: 'Independent Cinema' } });
  expect(screen.getByRole('textbox', { name: 'URL slug' })).toHaveValue('independent-cinema');
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByRole('row', { name: /independent cinema.*visible/i })).toBeInTheDocument();
  fireEvent.click(sidebar.getByRole('button', { name: 'Upload content' }));
  expect(within(screen.getByRole('combobox', { name: 'Browse category' })).getByRole('option', { name: 'Independent Cinema' })).toBeInTheDocument();
});

test('requires policy copy before publication and persists the approved edit', async () => {
  const { unmount } = render(<App />);
  function showAppPages() {
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Workspace' })).getByRole('button', { name: 'Company Info' }));
    fireEvent.click(screen.getByRole('button', { name: 'App pages' }));
  }
  showAppPages();
  fireEvent.click(screen.getByRole('button', { name: 'Edit Privacy Policy' }));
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

test('toggles the admin theme, syncs the appearance page, and restores the choice after remount', () => {
  const { unmount } = render(<App />);
  fireEvent.click(screen.getByRole('switch', { name: 'Light theme' }));
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  fireEvent.click(screen.getByRole('button', { name: 'Appearance', exact: true }));
  expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked();
  fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
  expect(screen.getByRole('switch', { name: 'Light theme' })).toHaveAttribute('aria-checked', 'false');
  fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
  unmount();
  render(<App />);
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');
});

test('saves workspace profile details and updates its sidebar shortcut', async () => {
  const { unmount } = render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Open your profile' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Display name' }), { target: { value: 'Studio Editor' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Job title' }), { target: { value: 'Catalog Admin' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
  await screen.findByText('Profile saved.');
  expect(screen.getByRole('button', { name: 'Open your profile' })).toHaveTextContent('Studio Editor');
  unmount();
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Profile', exact: true }));
  expect(screen.getByRole('textbox', { name: 'Job title' })).toHaveValue('Catalog Admin');
});
