import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { backendForEachTest, openPanel } from 'testing/studioBackend';

const backend = backendForEachTest();
const bell = name => screen.findByRole('button', { name });

test('filters the activity, shows one event and marks it as read', async () => {
  await openPanel('/notifications');
  const table = within(await screen.findByRole('table', { name: 'Admin activity' }));
  expect(await bell('View notifications, 1 unread')).toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox', { name: 'Filter event type' }), { target: { value: 'Payment failed' } });
  expect(table.queryByRole('row', { name: /Account created/ })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search admin activity' }), { target: { value: 'rohan@viewer.test' } });
  fireEvent.click(table.getByRole('button', { name: 'View Payment failed' }));
  const details = within(screen.getByRole('dialog', { name: 'Payment failed' }));
  expect(details.getByText('pay_103')).toBeInTheDocument();
  fireEvent.click(details.getByRole('button', { name: 'Close' }));

  fireEvent.change(screen.getByRole('searchbox', { name: 'Search admin activity' }), { target: { value: '' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Filter event type' }), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: 'Mark as read: Account created' }));
  expect(await screen.findByText('Marked as read.')).toBeInTheDocument();
  expect(backend.call('POST', '/admin/activity/read').body).toEqual({ ids: ['e1'] });
  expect(await bell('View notifications')).toBeInTheDocument();
});

test('shows the latest events in the toolbar and clears only this list', async () => {
  await openPanel('/notifications');
  fireEvent.click(await bell('View notifications, 1 unread'));
  expect(within(screen.getByRole('region', { name: 'Notifications' })).getByText('Asha Rao joined.')).toBeInTheDocument();
  fireEvent.click(await bell('View notifications, 1 unread'));
  fireEvent.click(await screen.findByRole('button', { name: 'Clear' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Clear the whole list?' })).getByRole('button', { name: 'Clear list' }));
  expect(await screen.findByText('No events yet.')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('button', { name: 'View notifications' })).toBeInTheDocument());
  expect(backend.data.users).toEqual([]);
});
