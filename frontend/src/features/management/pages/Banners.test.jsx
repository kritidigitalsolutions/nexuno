import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { randomUUID } from 'crypto';
import Banners from './Banners';

beforeAll(() => {
  global.crypto ??= {};
  global.crypto.randomUUID ??= randomUUID;
});

const json = (data, status = 200) => Promise.resolve({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => 'application/json' },
  json: async () => data,
});

describe('Banners page', () => {
  const originalFetch = global.fetch;
  const originalHeaders = global.Headers;
  let stored;
  let requests;
  const renumber = list => list.map((banner, index) => ({ ...banner, priority: index + 1 }));
  beforeEach(() => {
    global.Headers ??= Map;
    requests = [];
    stored = [{ id: 'b1', name: 'Festive offer', headline: '', status: 'Published', priority: 1, imageUrl: 'https://cdn.example.com/offer.webp',
      linkType: 'url', linkUrl: 'https://bhiyu.example/offer', contentId: null, contentTitle: null, contentRating: null, audience: ['Adult'], hiddenFrom: [] }];
    global.fetch = jest.fn((url, options = {}) => {
      const method = options.method || 'GET';
      const body = options.body ? JSON.parse(options.body) : undefined;
      requests.push({ url, method, body });
      if (url.endsWith('/admin/titles')) return json({ success: true, data: [{ id: 't1', name: 'Tiranga', type: 'Film', status: 'Published' }] });
      if (url.endsWith('/admin/banners') && method === 'GET') return json({ success: true, data: stored });
      if (url.endsWith('/admin/banners') && method === 'POST') {
        const created = { id: 'b2', ...body, imageUrl: 'http://localhost:8080/api/media/banners/b2', contentTitle: body.contentId === 't1' ? 'Tiranga' : null,
          contentRating: 'U/A 13+', hiddenFrom: body.audience.filter(type => type === 'Kids') };
        const next = [...stored];
        next.splice((body.priority || next.length + 1) - 1, 0, created);
        stored = renumber(next);
        return json({ success: true, data: created }, 201);
      }
      if (url.endsWith('/admin/banners/b1') && method === 'DELETE') {
        stored = renumber(stored.filter(item => item.id !== 'b1'));
        return json({ success: true, data: { id: 'b1' } });
      }
      return json({ message: 'Not found' }, 404);
    });
  });
  afterEach(() => {
    global.fetch = originalFetch;
    global.Headers = originalHeaders;
  });

  test('uploads a banner that opens a title, first in the carousel', async () => {
    render(<Banners />);
    const table = within(await screen.findByRole('table', { name: 'Banners' }));
    expect(table.getByText('Festive offer')).toBeInTheDocument();
    expect(table.getByText('Link: bhiyu.example')).toBeInTheDocument();
    expect(table.getByRole('cell', { name: 'Adult' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add banner' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Add banner' }));
    fireEvent.change(dialog.getByRole('textbox', { name: 'Banner name' }), { target: { value: 'Weekend premiere' } });
    fireEvent.change(dialog.getByRole('textbox', { name: /^Headline/ }), { target: { value: 'Watch Tiranga now' } });
    fireEvent.change(dialog.getByRole('combobox', { name: /Priority/ }), { target: { value: '1' } });
    expect(dialog.queryByRole('combobox', { name: /Title to open/ })).not.toBeInTheDocument();
    fireEvent.change(dialog.getByRole('combobox', { name: 'When tapped' }), { target: { value: 'content' } });
    fireEvent.change(dialog.getByRole('combobox', { name: /Title to open/ }), { target: { value: 't1' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Upload file' }));
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], 'premiere.png', { type: 'image/png' });
    fireEvent.change(dialog.getByLabelText('Artwork file'), { target: { files: [file] } });
    fireEvent.click(dialog.getByRole('button', { name: 'Add banner' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent('Choose who sees this banner: Kids, Teen or Adult.');
    expect(requests.some(request => request.method === 'POST')).toBe(false);

    const showTo = within(dialog.getByRole('group', { name: 'Show to' }));
    for (const type of ['Teen', 'Adult', 'Kids', 'Adult']) fireEvent.click(showTo.getByRole('button', { name: type }));
    expect(['Kids', 'Teen', 'Adult'].map(name => showTo.getByRole('button', { name }).getAttribute('aria-pressed'))).toEqual(['true', 'true', 'false']);
    fireEvent.click(dialog.getByRole('button', { name: 'Add banner' }));

    expect(await screen.findByText('Banner added. Not shown to Kids: the title is rated U/A 13+.')).toHaveAttribute('role', 'status');
    const sent = requests.find(request => request.method === 'POST').body;
    expect(sent).toMatchObject({ name: 'Weekend premiere', headline: 'Watch Tiranga now', priority: 1, linkType: 'content', contentId: 't1', linkUrl: null, audience: ['Kids', 'Teen'] });
    expect(sent.image).toMatch(/^data:image\/png;base64,/);
    const rows = within(screen.getByRole('table', { name: 'Banners' })).getAllByRole('row').slice(1);
    expect(rows[0]).toHaveTextContent('Weekend premiere');
    expect(rows[0]).toHaveTextContent('Title: Tiranga');
    expect(rows[0]).toHaveTextContent('TeenNot shown to Kids: the title is rated U/A 13+');
    expect(rows[1]).toHaveTextContent('Festive offer');
    expect(within(rows[1]).getByRole('cell', { name: '2', exact: true })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Delete Festive offer' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete banner' }));
    await waitFor(() => expect(screen.queryByText('Festive offer')).not.toBeInTheDocument());
  });

  test('a web link must be entered for "Open a web link"', async () => {
    render(<Banners />);
    await screen.findByRole('table', { name: 'Banners' });
    fireEvent.click(screen.getByRole('button', { name: 'Add banner' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Add banner' }));
    fireEvent.change(dialog.getByRole('textbox', { name: 'Banner name' }), { target: { value: 'Offer' } });
    fireEvent.change(dialog.getByRole('combobox', { name: 'When tapped' }), { target: { value: 'url' } });
    expect(dialog.getByRole('textbox', { name: 'Web link' })).toBeRequired();
  });
});
