import { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import PushNotifications from './PushNotifications';
import { pushPath } from './notificationRoutes';

const json = (data, status = 200) => Promise.resolve({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => 'application/json' },
  json: async () => data,
});

function Page() {
  const [path, setPath] = useState(pushPath);
  return <PushNotifications notificationPath={path} onNotificationRoute={setPath} />;
}

describe('Push Notifications from the backend', () => {
  const originalFetch = global.fetch;
  const originalHeaders = global.Headers;
  let configured;
  let rows;
  let requests;
  beforeEach(() => {
    global.Headers ??= Map;
    configured = true;
    requests = [];
    rows = [{ id: 'n1', name: 'Old news', message: 'Already sent.', type: 'Offers', audience: 'Subscribers', state: 'Published', contentId: null,
      publishedAt: '2026-12-10T10:00:00.000Z', updated: '2026-12-10',
      push: { status: 'sent', users: 1, tokens: 2, successCount: 2, failureCount: 0, removedTokens: 0, sentAt: '2026-12-10T10:00:00.000Z' } }];
    global.fetch = jest.fn((url, options = {}) => {
      const method = options.method || 'GET';
      const body = options.body ? JSON.parse(options.body) : undefined;
      requests.push([method, url.replace(/^.*\/api/, ''), body]);
      if (url.endsWith('/admin/notifications') && method === 'GET') return json({ success: true, data: rows });
      if (url.endsWith('/admin/push/status')) return json({ success: true, data: { configured } });
      if (url.endsWith('/admin/titles')) return json({ success: true, data: [{ id: 't1', name: 'Raag of the River' }] });
      if (url.endsWith('/admin/notifications') && method === 'POST') {
        const saved = { ...body, id: 'n2', publishedAt: '2026-12-14T09:00:00.000Z', updated: '2026-12-14',
          push: body.state === 'Published' ? { status: 'sent', users: 3, tokens: 4, successCount: 3, failureCount: 1, removedTokens: 1, sentAt: '2026-12-14T09:00:00.000Z' } : null };
        rows = [saved, ...rows];
        return json({ success: true, data: saved }, 201);
      }
      if (url.endsWith('/admin/notifications/n1/push')) {
        return json({ success: true, data: { ...rows.find(row => row.id === 'n1'), push: { status: 'no_recipients', users: 0, tokens: 0, successCount: 0, failureCount: 0, removedTokens: 0, sentAt: '' } } });
      }
      if (url.endsWith('/admin/notifications/n1') && method === 'DELETE') return json({ success: true, message: 'The notification has been deleted.' });
      return json({ message: 'Not found' }, 404);
    });
  });
  afterEach(() => {
    global.fetch = originalFetch;
    global.Headers = originalHeaders;
  });

  test('sends a push and shows the delivery outcome in Records', async () => {
    render(<Page />);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Notification title' }), { target: { value: 'Weekend premiere' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'A new title is ready to watch.' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Opens title' }), { target: { value: 't1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send push' }));
    expect(await screen.findByText('Published. Push: Delivered to 3 devices, 1 failed.')).toHaveAttribute('role', 'status');
    expect(requests).toContainEqual(['POST', '/admin/notifications', {
      name: 'Weekend premiere', message: 'A new title is ready to watch.', type: 'New Releases', audience: 'All users', state: 'Published', contentId: 't1',
    }]);
    const table = within(screen.getByRole('table', { name: 'Push records' }));
    expect(table.getByText('Weekend premiere')).toBeInTheDocument();
    expect(table.getByText('Delivered to 2 devices')).toBeInTheDocument();
  });

  test('saves a draft without sending, sends a push again and deletes', async () => {
    render(<Page />);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Notification title' }), { target: { value: 'Later' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'Not yet.' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Delivery' }), { target: { value: 'Draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Draft saved. Nothing was sent.')).toBeInTheDocument();
    expect(screen.getByText('Not sent (draft)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send push again: Later' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Send push again: Old news' }));
    expect(await screen.findByText('Old news: No devices to notify.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Delete Old news' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete notification' }));
    await waitFor(() => expect(screen.queryByRole('table', { name: 'Push records' })).not.toHaveTextContent('Old news'));
  });

  test('explains that no push is sent while Firebase is not set up', async () => {
    configured = false;
    render(<Page />);
    expect(await screen.findByRole('note')).toHaveTextContent('Firebase is not set up on the server');
    expect(screen.getByText(/No push goes out until Firebase is set up/)).toBeInTheDocument();
  });
});
