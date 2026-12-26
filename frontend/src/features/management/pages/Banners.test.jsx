import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { backendForEachTest, openPanel } from 'testing/studioBackend';

const backend = backendForEachTest(() => ({
  banners: [{ id: 'b1', name: 'Festive offer', headline: '', status: 'Published', priority: 1, imageUrl: 'https://cdn.example.com/offer.webp',
    linkType: 'url', linkUrl: 'https://bhiyu.example/offer', contentId: null, contentTitle: null, contentRating: null, audience: ['Adult'], hiddenFrom: [] }],
}));
beforeEach(() => {
  // As on the backend: a new banner takes its priority, the others move on.
  backend.on('POST /admin/banners', body => {
    const created = { id: 'b2', ...body, imageUrl: 'http://localhost:8080/api/media/banners/b2', contentTitle: body.contentId === 't1' ? 'River Song' : null,
      contentRating: 'U/A 13+', hiddenFrom: body.audience.filter(type => type === 'Kids') };
    const next = [...backend.data.banners];
    next.splice(body.priority - 1, 0, created);
    backend.data.banners = next.map((banner, index) => ({ ...banner, priority: index + 1 }));
    return created;
  });
});

test('uploads a banner that opens a title, first in the carousel', async () => {
  await openPanel('/banners');
  const table = within(await screen.findByRole('table', { name: 'Banners' }));
  expect(table.getByText('Festive offer')).toBeInTheDocument();
  expect(table.getByText('Link: bhiyu.example')).toBeInTheDocument();
  expect(table.getByRole('cell', { name: 'Adult' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Add banner' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Add banner' }));
  fireEvent.change(dialog.getByRole('textbox', { name: 'Banner name' }), { target: { value: 'Weekend premiere' } });
  fireEvent.change(dialog.getByRole('textbox', { name: /^Headline/ }), { target: { value: 'Watch River Song now' } });
  fireEvent.change(dialog.getByRole('combobox', { name: /Priority/ }), { target: { value: '1' } });
  expect(dialog.queryByRole('combobox', { name: /Title to open/ })).not.toBeInTheDocument();
  fireEvent.change(dialog.getByRole('combobox', { name: 'When tapped' }), { target: { value: 'content' } });
  fireEvent.change(dialog.getByRole('combobox', { name: /Title to open/ }), { target: { value: 't1' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Upload file' }));
  const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], 'premiere.png', { type: 'image/png' });
  fireEvent.change(dialog.getByLabelText('Artwork file'), { target: { files: [file] } });
  fireEvent.click(dialog.getByRole('button', { name: 'Add banner' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent('Choose who sees this banner: Kids, Teen or Adult.');
  expect(backend.call('POST', '/admin/banners')).toBeUndefined();

  const showTo = within(dialog.getByRole('group', { name: 'Show to' }));
  for (const type of ['Teen', 'Adult', 'Kids', 'Adult']) fireEvent.click(showTo.getByRole('button', { name: type }));
  expect(['Kids', 'Teen', 'Adult'].map(name => showTo.getByRole('button', { name }).getAttribute('aria-pressed'))).toEqual(['true', 'true', 'false']);
  fireEvent.click(dialog.getByRole('button', { name: 'Add banner' }));

  expect(await screen.findByText('Banner added. Not shown to Kids: the title is rated U/A 13+.')).toBeInTheDocument();
  const sent = backend.call('POST', '/admin/banners').body;
  expect(sent).toMatchObject({ name: 'Weekend premiere', headline: 'Watch River Song now', priority: 1, linkType: 'content', contentId: 't1', linkUrl: null, audience: ['Kids', 'Teen'] });
  expect(sent.image).toMatch(/^data:image\/png;base64,/);
  const rows = within(screen.getByRole('table', { name: 'Banners' })).getAllByRole('row').slice(1);
  expect(rows[0]).toHaveTextContent('Weekend premiere');
  expect(rows[0]).toHaveTextContent('Title: River Song');
  expect(rows[0]).toHaveTextContent('TeenNot shown to Kids: the title is rated U/A 13+');
  expect(rows[1]).toHaveTextContent('Festive offer');
  expect(within(rows[1]).getByRole('cell', { name: '2', exact: true })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('switch', { name: 'Show Festive offer in the app' }));
  expect(await screen.findByText('Festive offer is hidden from the app.')).toBeInTheDocument();
  expect(backend.call('PATCH', '/admin/banners/b1').body).toEqual({ status: 'Draft' });

  fireEvent.click(screen.getByRole('button', { name: 'View Weekend premiere' }));
  const details = screen.getByRole('dialog', { name: 'Weekend premiere' });
  expect(within(details).getByRole('img', { name: 'Weekend premiere' })).toHaveAttribute('src', 'http://localhost:8080/api/media/banners/b2');
  expect(details).toHaveTextContent('Opens this title');
  expect(details).toHaveTextContent('River Song');
  fireEvent.click(within(details).getByRole('button', { name: 'Close' }));

  fireEvent.click(screen.getByRole('button', { name: 'Delete Festive offer' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete banner' }));
  await waitFor(() => expect(screen.queryByText('Festive offer')).not.toBeInTheDocument());
});

test('a web link must be entered for "Open a web link"', async () => {
  await openPanel('/banners');
  await screen.findByRole('table', { name: 'Banners' });
  fireEvent.click(screen.getByRole('button', { name: 'Add banner' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Add banner' }));
  fireEvent.change(dialog.getByRole('textbox', { name: 'Banner name' }), { target: { value: 'Offer' } });
  fireEvent.change(dialog.getByRole('combobox', { name: 'When tapped' }), { target: { value: 'url' } });
  expect(dialog.getByRole('textbox', { name: 'Web link' })).toBeRequired();
});
