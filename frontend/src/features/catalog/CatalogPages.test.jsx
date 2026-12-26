import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { backendForEachTest, openPanel, refusal } from 'testing/studioBackend';

const backend = backendForEachTest();
const button = name => screen.getByRole('button', { name });
const row = name => screen.getByRole('row', { name });

async function openLibrary() {
  const view = await openPanel('/content-library');
  await screen.findByRole('row', { name: /River Song/ });
  return view;
}

test('filters, counts and sorts the titles of the backend', async () => {
  await openLibrary();
  const totals = within(screen.getByRole('group', { name: 'Catalog totals' }));
  expect(totals.getByRole('button', { name: 'Total catalog: 3 titles' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(totals.getByRole('button', { name: 'Drafts: 1 title' }));
  expect(screen.getByRole('combobox', { name: 'Filter by status' })).toHaveValue('Draft');
  expect(screen.getByText('Showing 1 of 3 titles')).toBeInTheDocument();
  expect(row(/Short Rain/)).toBeInTheDocument();

  fireEvent.click(totals.getByRole('button', { name: 'Total catalog: 3 titles' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Filter by type' }), { target: { value: 'Series' } });
  expect(screen.queryByRole('row', { name: /River Song/ })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('textbox', { name: 'Search titles' }), { target: { value: 'nothing like this' } });
  expect(screen.getByText('No titles match your filters.')).toBeInTheDocument();
  fireEvent.click(button('Reset filters'));
  const names = () => screen.getAllByRole('row').slice(1).map(item => item.querySelector('strong').textContent);
  expect(names()).toEqual(['River Song', 'Harbour Lights', 'Short Rain']);
  fireEvent.change(screen.getByRole('combobox', { name: 'Sort titles' }), { target: { value: 'oldest' } });
  expect(names()).toEqual(['Short Rain', 'Harbour Lights', 'River Song']);
  fireEvent.change(screen.getByRole('combobox', { name: 'Sort titles' }), { target: { value: 'priority' } });
  expect(names()[0]).toBe('Harbour Lights');
});

test('says why the catalog did not load and tries again', async () => {
  backend.on('GET /admin/titles', () => { throw refusal(503, 'The database is not available.'); });
  await openPanel('/content-library');
  expect(await screen.findByRole('heading', { name: 'Could not load the Content Library' })).toBeInTheDocument();
  expect(screen.getByText('The database is not available.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Upload content/ })).not.toBeInTheDocument();
  backend.on('GET /admin/titles', null);
  fireEvent.click(button('Try again'));
  expect(await screen.findByRole('row', { name: /River Song/ })).toBeInTheDocument();
});

test('View shows the artwork, details and audience of a title', async () => {
  await openLibrary();
  Object.assign(backend.data.titles[0], { views: 1200, stats: { viewers: 40, completed: 12, watchHours: 31, watchlists: 1 } });
  fireEvent.click(button('View River Song'));
  const details = within(screen.getByRole('dialog', { name: 'River Song' }));
  expect(details.getByRole('img', { name: 'River Song poster' })).toHaveAttribute('src', 'https://cdn.test/river-poster.webp');
  expect(details.getByText('A short synopsis.')).toBeInTheDocument();
  expect(details.getByText('Asha Rao')).toBeInTheDocument();
  expect(details.getByText('Movies')).toBeInTheDocument();
  expect(await details.findByText('1,200')).toBeInTheDocument();
  expect(details.getByText('1 profile')).toBeInTheDocument();
  fireEvent.click(details.getByRole('button', { name: 'Videos and artwork' }));
  expect(details.getByRole('img', { name: 'River Song thumbnail artwork' })).toHaveAttribute('src', 'https://cdn.test/river.webp');
  expect(details.getByRole('link', { name: 'https://cdn.test/river.mp4' })).toBeInTheDocument();
  fireEvent.click(details.getByRole('button', { name: 'Edit title' }));
  expect(screen.getByRole('heading', { name: 'Edit title', level: 1 })).toBeInTheDocument();
});

test('hides and publishes a title from the list, and shows why it cannot go live', async () => {
  await openLibrary();
  fireEvent.click(screen.getByRole('switch', { name: 'Show River Song in the app' }));
  expect(await screen.findByText('River Song is hidden from the app.')).toBeInTheDocument();
  const sent = backend.call('PATCH', '/admin/titles/t1');
  expect(sent.body).toEqual({ status: 'Draft' });
  expect(sent.headers.get('If-Match')).toBe('"v1"');
  expect(screen.getByRole('switch', { name: 'Show River Song in the app' })).toHaveAttribute('aria-checked', 'false');
  fireEvent.click(screen.getByRole('switch', { name: 'Show River Song in the app' }));
  expect(await screen.findByText('River Song is now in the app.')).toBeInTheDocument();
  expect(backend.call('PATCH', '/admin/titles/t1').headers.get('If-Match')).toBe('"v2"');

  backend.on('PATCH /admin/titles/t3', () => { throw refusal(400, 'Attach the main video.', 'TITLE_INCOMPLETE'); });
  fireEvent.click(screen.getByRole('switch', { name: 'Show Short Rain in the app' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Short Rain is not published: Attach the main video.');
  expect(row(/Short Rain/)).toHaveTextContent('Draft');
});

test('sets the app priority from the list', async () => {
  await openLibrary();
  fireEvent.click(button('No app priority for River Song. Change'));
  const dialog = within(screen.getByRole('dialog', { name: 'App priority' }));
  const priority = dialog.getByLabelText('Priority');
  fireEvent.change(priority, { target: { value: '0.5' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Save priority' }));
  expect(dialog.getByRole('alert')).toHaveTextContent('whole number from 1 to 9999');
  fireEvent.change(priority, { target: { value: '1' } });
  expect(dialog.getByText(/Also priority 1: Harbour Lights/)).toBeInTheDocument();
  fireEvent.change(priority, { target: { value: '2' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Save priority' }));
  expect(await screen.findByText('River Song is now priority 2 in the app.')).toBeInTheDocument();
  expect(button('App priority 2 for River Song. Change')).toHaveTextContent('#2');
});

test('deletes a title only after confirmation and keeps the dialog open when that fails', async () => {
  await openLibrary();
  fireEvent.click(button('Delete River Song'));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete title?' })).getByRole('button', { name: 'Cancel' }));
  expect(backend.call('DELETE', '/admin/titles/t1')).toBeUndefined();

  backend.on('DELETE /admin/titles/t1', () => { throw refusal(503, 'Deletion is not available.'); });
  fireEvent.click(button('Delete River Song'));
  const dialog = within(screen.getByRole('dialog', { name: 'Delete title?' }));
  fireEvent.click(dialog.getByRole('button', { name: 'Delete title' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent('Deletion is not available.');
  backend.on('DELETE /admin/titles/t1', null);
  fireEvent.click(dialog.getByRole('button', { name: 'Delete title' }));
  await waitFor(() => expect(screen.queryByRole('row', { name: /River Song/ })).not.toBeInTheDocument());
  expect(screen.getByText('River Song deleted.')).toBeInTheDocument();
  expect(button('Total catalog: 2 titles')).toBeInTheDocument();
  expect(backend.data.titles.map(title => title.id)).toEqual(['t2', 't3']);
});

test('previews a title with a video and opens it in the editor', async () => {
  await openLibrary();
  expect(button('Preview Short Rain')).toBeDisabled();
  fireEvent.click(button('Preview River Song'));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'River Song' })).getByRole('button', { name: 'Open in studio' }));
  expect(screen.getByRole('heading', { name: 'Video & audio', level: 2 })).toBeInTheDocument();
  fireEvent.click(button('Back to details'));
  expect(screen.getByRole('heading', { name: 'Details', level: 2 })).toHaveFocus();
});

test('saves an edited title as a draft and explains a change made elsewhere', async () => {
  await openLibrary();
  fireEvent.click(button('Edit River Song'));
  fireEvent.change(screen.getByRole('textbox', { name: 'Display title' }), { target: { value: 'River Songs' } });
  backend.data.titles[0].etag = '"v7"';
  fireEvent.click(button('Save draft'));
  expect(await screen.findByRole('alert')).toHaveTextContent('This title changed on the backend. Reload the catalog and try again.');
  backend.data.titles[0].etag = '"v1"';
  fireEvent.click(button('Save draft'));
  expect(await screen.findByRole('row', { name: /River Songs.*Draft/ })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/content-library');
});

test('uploads the chosen files first, then creates the title with their addresses', async () => {
  await openPanel('/upload-content');
  fireEvent.change(await screen.findByRole('textbox', { name: 'Display title' }), { target: { value: 'My short' } });
  const category = screen.getByRole('combobox', { name: 'Browse category' });
  expect(Array.from(category.options, option => option.text)).toEqual(['Uncategorized', 'Movies', 'Web Series']);
  fireEvent.click(button('Continue to video & audio'));
  expect(screen.getByRole('heading', { name: 'Video & audio', level: 2 })).toHaveFocus();
  const main = within(screen.getByRole('region', { name: 'Main video', exact: true }));
  expect(within(main.getByRole('group', { name: 'Main video source' })).getAllByRole('button').map(item => item.textContent)).toEqual(['Upload file', 'Use link']);
  const video = new File(['video'], 'short.mp4', { type: 'video/mp4' });
  fireEvent.change(main.getByLabelText('Main video file'), { target: { files: [video] } });
  expect(main.getByRole('status')).toHaveTextContent('short.mp4');
  const trailer = within(screen.getByRole('region', { name: 'Trailer', exact: true }));
  fireEvent.click(trailer.getByRole('button', { name: 'Use link' }));
  fireEvent.change(trailer.getByRole('textbox', { name: 'Trailer URL' }), { target: { value: 'https://cdn.test/trailer.mp4' } });
  fireEvent.click(trailer.getByRole('button', { name: 'Attach link' }));
  expect(trailer.getByRole('status')).toHaveTextContent('Link attached');
  fireEvent.click(button('Save draft'));

  expect(await screen.findByRole('row', { name: /My short.*Draft/ })).toBeInTheDocument();
  const upload = backend.call('POST', '/admin/uploads');
  expect(upload.body).toBe(video);
  expect(upload.headers.get('Content-Type')).toBe('video/mp4');
  expect(Object.fromEntries(upload.query)).toEqual({ type: 'video', name: 'short.mp4' });
  expect(backend.call('POST', '/admin/titles').body.assets).toEqual({
    main: { kind: 'url', url: 'http://localhost:8080/api/media/uploads/video/short.mp4', format: 'file', name: 'short.mp4' },
    trailer: { kind: 'url', url: 'https://cdn.test/trailer.mp4', format: 'auto' },
  });
});

test('publishes from the editor only once everything needed is there', async () => {
  await openPanel('/upload-content');
  fireEvent.change(await screen.findByRole('textbox', { name: 'Display title' }), { target: { value: 'Not ready' } });
  fireEvent.click(button('Distribution'));
  fireEvent.change(screen.getByRole('combobox', { name: 'Publishing status' }), { target: { value: 'Published' } });
  fireEvent.click(button('Publish title'));
  expect(screen.getByRole('alert')).toHaveTextContent('Fill in genre, synopsis, release date, and age rating.');
  expect(screen.getByRole('heading', { name: 'Details', level: 2 })).toBeInTheDocument();
  expect(backend.call('POST', '/admin/titles')).toBeUndefined();
});
