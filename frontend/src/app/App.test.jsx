import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { backendForEachTest, openPanel, settle } from 'testing/studioBackend';

backendForEachTest();
const sidebar = () => within(screen.getByRole('navigation', { name: 'Workspace' }));
function searchWorkspace(value) {
  fireEvent.click(screen.getByRole('button', { name: 'Search workspace' }));
  const search = within(screen.getByRole('search', { name: 'Workspace search' }));
  fireEvent.change(search.getByRole('textbox'), { target: { value } });
  return search;
}

test('changes the desktop sidebar width only with its manual toggle', async () => {
  await openPanel();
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
  await settle();
});

test('toggles the admin theme and keeps the choice', async () => {
  const { unmount } = await openPanel();
  const theme = () => screen.getByRole('switch', { name: 'Light theme' });
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  expect(theme()).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(theme());
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  expect(theme()).toHaveAttribute('aria-checked', 'false');
  unmount();
  await openPanel();
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  fireEvent.click(theme());
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');
});

test('opens real page links from workspace search and follows browser Back and Forward', async () => {
  await openPanel();
  const nav = sidebar();
  expect(screen.getByLabelText('Nexuno Studio Panel')).toHaveTextContent('NexunoStudio Panel');
  expect(nav.getByRole('link', { name: 'Upload content' })).toHaveAttribute('href', '/upload-content');
  fireEvent.click(nav.getByRole('link', { name: 'Analytics' }));
  expect(window.location.pathname).toBe('/analytics');
  const result = searchWorkspace('privacy').getByRole('link', { name: 'Legal Policies' });
  expect(result).toHaveAttribute('href', '/legal-policies');
  fireEvent.click(result);
  expect(screen.getByRole('heading', { name: 'Legal Policies', level: 1 })).toBeVisible();
  window.history.back();
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Analytics', level: 1 })).toBeVisible());
  expect(nav.getByRole('link', { name: 'Analytics' })).toHaveAttribute('aria-current', 'page');
  window.history.forward();
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Legal Policies', level: 1 })).toBeVisible());
  await settle();
});

test('restores the page and catalog search directly from the URL', async () => {
  const first = await openPanel('/content-library?q=Harbour');
  expect(await screen.findByRole('textbox', { name: 'Search titles' })).toHaveValue('Harbour');
  expect(screen.getByRole('row', { name: /Harbour Lights/ })).toBeInTheDocument();
  expect(screen.queryByRole('row', { name: /River Song/ })).not.toBeInTheDocument();
  first.unmount();
  await openPanel('/upload-content');
  expect(sidebar().getByRole('link', { name: 'Upload content' })).toHaveAttribute('aria-current', 'page');
  expect(await screen.findByRole('textbox', { name: 'Display title' })).toBeInTheDocument();
});

test.each([['Payment Gateway', '/payment-gateway'], ['Watchlist', '/watchlist'], ['Downloads', '/downloads'], ['Audience', '/audience']])(
  'has no %s page, link or search entry', async (name, path) => {
    await openPanel(path);
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(sidebar().queryByRole('link', { name, exact: true })).not.toBeInTheDocument();
    expect(searchWorkspace(name).getByText('No matching pages.')).toBeInTheDocument();
  });

test('opens Subscriptions from its old address too', async () => {
  await openPanel('/subscriber-plans');
  expect(screen.getByRole('heading', { name: 'Subscriptions', level: 1 })).toBeInTheDocument();
  expect(sidebar().getByRole('link', { name: 'Subscriptions', exact: true })).toHaveAttribute('href', '/subscriptions');
});
