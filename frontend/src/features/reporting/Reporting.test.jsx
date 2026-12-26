import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { backendForEachTest, openPanel, refusal, settle } from 'testing/studioBackend';

const backend = backendForEachTest();
const region = name => within(screen.getByRole('region', { name }));

test('Overview counts the waiting work and opens it', async () => {
  await openPanel();
  const queue = within(await screen.findByRole('region', { name: 'Needs attention' }));
  await waitFor(() => expect(queue.getByRole('button', { name: /Open support tickets/ })).toHaveTextContent('1'));
  expect(queue.getByRole('button', { name: /Draft app pages/ })).toHaveTextContent('1');
  await waitFor(() => expect(queue.getByRole('button', { name: /Draft titles/ })).toHaveTextContent('1'));
  expect(screen.queryByText('Workspace summary')).not.toBeInTheDocument();
  expect(document.body).not.toHaveTextContent(/demo/i);
  fireEvent.click(queue.getByRole('button', { name: /Draft titles/ }));
  expect(await screen.findByRole('combobox', { name: 'Filter by status' })).toHaveValue('Draft');
  expect(screen.getByRole('row', { name: /Short Rain/ })).toBeInTheDocument();
  await settle();
});

test('Overview opens the catalog with the chosen publishing status', async () => {
  await openPanel();
  await screen.findByRole('row', { name: /River Song/ });
  fireEvent.click(region('Publishing pipeline').getByRole('button', { name: /scheduled/i }));
  expect(screen.getByRole('combobox', { name: 'Filter by status' })).toHaveValue('Scheduled');
  expect(screen.getByText('Harbour Lights')).toBeInTheDocument();
  expect(screen.queryByText('River Song')).not.toBeInTheDocument();
  await settle();
});

test('asks the backend for each of the five periods and keeps catalog figures', async () => {
  await openPanel('/analytics');
  expect(await screen.findByRole('region', { name: 'Viewing activity' })).toHaveTextContent('14.5');
  const period = screen.getByRole('combobox', { name: 'Reporting period' });
  expect(Array.from(period.options, option => option.text)).toEqual(['Day', 'Week', 'Month', 'Year', 'All']);
  expect(period).toHaveValue('Month');
  const mix = await waitFor(() => {
    expect(region('Catalog mix').getByRole('progressbar', { name: 'Drama share of catalog' })).toHaveAttribute('value', '1');
    return screen.getByRole('region', { name: 'Catalog mix' }).textContent;
  });
  expect(region('Access tier distribution').getByText('Subscription')).toBeInTheDocument();
  for (const [value, range, words] of [['Day', 'day', 'Last 24 hours'], ['Week', 'week', 'Last 7 days'], ['Year', 'year', 'Last 12 months'], ['All', 'all', 'All time']]) {
    fireEvent.change(await screen.findByRole('combobox', { name: 'Viewing activity period' }), { target: { value } });
    await waitFor(() => expect(screen.getByRole('region', { name: 'Viewing activity' })).toHaveTextContent(words));
    expect(backend.call('GET', '/admin/analytics').query.get('range')).toBe(range);
    expect(period).toHaveValue(value);
  }
  expect(screen.getByRole('region', { name: 'Catalog mix' }).textContent).toBe(mix);
  fireEvent.click(region('Viewing activity').getByRole('button', { name: 'Line' }));
  expect(region('Viewing activity').getByRole('button', { name: 'Line' })).toHaveAttribute('aria-pressed', 'true');
});

test('shows sign-ups and revenue, and says so when nothing was recorded', async () => {
  const { unmount } = await openPanel('/analytics');
  expect(await screen.findByRole('region', { name: 'New user sign-ups' })).toHaveTextContent('3Accounts created');
  expect(screen.getByRole('region', { name: 'Paid revenue' })).toHaveTextContent('748');
  for (const name of ['Active subscriptions by plan', 'Payment outcomes']) expect(screen.queryByRole('region', { name })).not.toBeInTheDocument();
  unmount();

  const nothing = { total: 0, points: [{ label: '14 Dec', value: 0 }] };
  Object.assign(backend.data.report, { watch: nothing, signups: nothing, revenue: nothing });
  await openPanel('/analytics');
  expect(await screen.findByText('No new accounts recorded for this period.')).toBeInTheDocument();
  expect(screen.getByText('No paid amounts recorded for this period.')).toBeInTheDocument();
  expect(screen.getByText(/Nobody has watched anything in this period/)).toBeInTheDocument();
});

test('explains a failed report, keeps the catalog figures and tries again', async () => {
  backend.on('GET /admin/analytics', () => { throw refusal(503, 'Reports are not available.'); });
  await openPanel('/analytics');
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load performanceReports are not available.');
  expect(screen.getByRole('region', { name: 'Catalog mix' })).toBeInTheDocument();
  backend.on('GET /admin/analytics', null);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('region', { name: 'Viewing activity' })).toHaveTextContent('14.5');
});
