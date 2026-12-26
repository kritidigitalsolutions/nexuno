import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { backendForEachTest, openPanel } from 'testing/studioBackend';

const push = { status: 'sent', users: 1, tokens: 2, successCount: 2, failureCount: 0, removedTokens: 0, sentAt: '2026-12-10T10:00:00.000Z' };
const backend = backendForEachTest(() => ({
  notifications: [{ id: 'n1', name: 'Old news', message: 'Already sent.', type: 'Offers', audience: 'Subscribers', state: 'Published', contentId: null,
    publishedAt: '2026-12-10T10:00:00.000Z', createdAt: '2026-12-10T10:00:00.000Z', updatedAt: '2026-12-10T10:00:00.000Z', push }],
}));
beforeEach(() => {
  // As on the backend: publishing sends the push once and records its outcome.
  backend.on('POST /admin/notifications', body => {
    const saved = { ...body, id: 'n2', publishedAt: '2026-12-14T09:00:00.000Z', updatedAt: '2026-12-14T09:00:00.000Z',
      push: body.state === 'Published' ? { ...push, users: 3, tokens: 4, successCount: 3, failureCount: 1 } : null };
    backend.data.notifications = [saved, ...backend.data.notifications];
    return saved;
  });
  backend.on('POST /admin/notifications/n1/push', () => ({ ...backend.data.notifications.find(row => row.id === 'n1'),
    push: { ...push, status: 'no_recipients', users: 0, tokens: 0, successCount: 0, sentAt: '' } }));
});

test('sends a push and shows the delivery outcome in Records', async () => {
  await openPanel('/push-notifications');
  fireEvent.change(await screen.findByRole('textbox', { name: 'Notification title' }), { target: { value: 'Weekend premiere' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'A new title is ready to watch.' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Opens title' }), { target: { value: 't1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send push' }));
  expect(await screen.findByText('Published. Push: Delivered to 3 devices, 1 failed.')).toBeInTheDocument();
  expect(backend.call('POST', '/admin/notifications').body).toEqual({
    name: 'Weekend premiere', message: 'A new title is ready to watch.', type: 'New Releases', audience: 'All users', state: 'Published', contentId: 't1',
  });
  expect(window.location.pathname).toBe('/push-notifications/records');
  const table = within(screen.getByRole('table', { name: 'Push records' }));
  expect(table.getByText('Weekend premiere')).toBeInTheDocument();
  expect(table.getByText('Delivered to 2 devices')).toBeInTheDocument();
});

test('saves a draft without sending, sends a push again and deletes', async () => {
  await openPanel('/push-notifications');
  fireEvent.change(await screen.findByRole('textbox', { name: 'Notification title' }), { target: { value: 'Later' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'Not yet.' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Delivery' }), { target: { value: 'Draft' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  expect(await screen.findByText('Draft saved. Nothing was sent.')).toBeInTheDocument();
  expect(screen.getByText('Not sent (draft)')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Send push again: Later' })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Send push again: Old news' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Send the push again?' })).getByRole('button', { name: 'Send push' }));
  expect(await screen.findByText('Old news: No devices to notify.')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('switch', { name: 'Show Old news in the app' }));
  expect(await screen.findByText('Old news is hidden from the app.')).toBeInTheDocument();
  expect(backend.call('PATCH', '/admin/notifications/n1').body).toEqual({ state: 'Draft' });

  fireEvent.click(screen.getByRole('button', { name: 'Delete Old news' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete notification' }));
  await waitFor(() => expect(screen.queryByRole('table', { name: 'Push records' })).not.toHaveTextContent('Old news'));
});

test('explains that no push is sent while Firebase is not set up', async () => {
  backend.on('GET /admin/push/status', () => ({ configured: false }));
  await openPanel('/push-notifications');
  expect(await screen.findByRole('note')).toHaveTextContent('Firebase is not set up on the server');
  expect(screen.getByText(/No push goes out until Firebase is set up/)).toBeInTheDocument();
});
