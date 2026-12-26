import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { backendForEachTest, openPanel } from 'testing/studioBackend';

const backend = backendForEachTest(() => ({
  avatars: [{ id: 'a1', name: 'Explorer', category: 'General', status: 'Published', sortOrder: 1, imageUrl: 'http://localhost:8080/api/media/avatars/a1',
    source: 'upload', imageSize: 2048, createdAt: '2026-12-14T09:00:00.000Z', updatedAt: '2026-12-14T09:00:00.000Z' }],
}));
const button = name => screen.getByRole('button', { name });
const png = name => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], name, { type: 'image/png' });

test('adds an uploaded avatar, hides, views and deletes one', async () => {
  await openPanel('/avatars');
  const table = within(await screen.findByRole('table', { name: 'Avatars' }));
  expect(table.getByText('Explorer')).toBeInTheDocument();

  fireEvent.click(button('Add avatar'));
  const form = within(screen.getByRole('dialog', { name: 'Add avatar' }));
  fireEvent.change(form.getByLabelText('Avatar name'), { target: { value: 'Pilot' } });
  fireEvent.click(form.getByRole('button', { name: 'Upload file' }));
  fireEvent.change(form.getByLabelText('Artwork file'), { target: { files: [png('pilot.png')] } });
  fireEvent.click(form.getByRole('button', { name: 'Add avatar' }));
  expect(await screen.findByText('Avatar added.')).toBeInTheDocument();
  expect(table.getByText('Pilot')).toBeInTheDocument();
  const { body } = backend.call('POST', '/admin/avatars');
  expect(body).toMatchObject({ name: 'Pilot', category: 'General', status: 'Published' });
  expect(body.image).toMatch(/^data:image\/png;base64,/);

  fireEvent.click(screen.getByRole('switch', { name: 'Show Explorer in the app' }));
  expect(await screen.findByText('Explorer is hidden from the app.')).toBeInTheDocument();
  expect(backend.call('PATCH', '/admin/avatars/a1').body).toEqual({ status: 'Draft' });

  fireEvent.click(button('View Explorer'));
  const details = screen.getByRole('dialog', { name: 'Explorer' });
  expect(within(details).getByRole('img', { name: 'Explorer' })).toHaveAttribute('src', 'http://localhost:8080/api/media/avatars/a1');
  expect(details).toHaveTextContent('Uploaded file, 2 KB');
  fireEvent.click(within(details).getByRole('button', { name: 'Close' }));

  fireEvent.click(button('Delete Explorer'));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete avatar' })).getByRole('button', { name: 'Delete avatar' }));
  await waitFor(() => expect(table.queryByText('Explorer')).not.toBeInTheDocument());
  expect(screen.getByText('Avatar deleted.')).toBeInTheDocument();
});

test('says when the backend stops answering and tries again', async () => {
  await openPanel('/settings');
  backend.down = true;
  fireEvent.click(screen.getByRole('link', { name: 'Avatars' }));
  expect(await screen.findByRole('heading', { name: 'Could not load avatars' })).toBeInTheDocument();
  expect(screen.getByText(/unreachable at http:\/\/localhost:8080\/api/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Add avatar' })).not.toBeInTheDocument();
  backend.down = false;
  fireEvent.click(button('Try again'));
  expect(await screen.findByRole('table', { name: 'Avatars' })).toBeInTheDocument();
});
