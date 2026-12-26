import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { backendForEachTest, openPanel, refusal } from 'testing/studioBackend';

const backend = backendForEachTest();
const button = name => screen.getByRole('button', { name });
const table = () => within(screen.getByRole('table', { name: 'Browse categories' }));
const names = () => table().getAllByRole('rowheader').map(cell => cell.querySelector('strong').textContent);

async function openCategories() {
  await openPanel('/categories');
  await screen.findByRole('table', { name: 'Browse categories' });
}

test('adds a category that the upload form then offers', async () => {
  await openCategories();
  fireEvent.click(button('Add category'));
  const form = within(screen.getByRole('dialog', { name: 'New category' }));
  fireEvent.change(form.getByRole('textbox', { name: 'Category name' }), { target: { value: 'Movies' } });
  expect(form.getByRole('textbox', { name: /^URL slug/ })).toHaveValue('movies');
  fireEvent.click(form.getByRole('button', { name: 'Add category' }));
  expect(await form.findByRole('alert')).toHaveTextContent('Use a unique category name and URL slug.');
  fireEvent.change(form.getByRole('textbox', { name: 'Category name' }), { target: { value: 'Independent Cinema' } });
  fireEvent.click(form.getByRole('button', { name: 'Add category' }));
  expect(await screen.findByText('Category added.')).toBeInTheDocument();
  expect(backend.call('POST', '/admin/categories').body).toEqual({ name: 'Independent Cinema', slug: 'independent-cinema', description: '', state: 'Visible' });
  fireEvent.click(screen.getByRole('link', { name: 'Upload content' }));
  expect(within(await screen.findByRole('combobox', { name: 'Browse category' })).getByRole('option', { name: 'Independent Cinema' })).toBeInTheDocument();
});

test('hides, views, edits and deletes a category', async () => {
  await openCategories();
  fireEvent.click(screen.getByRole('switch', { name: 'Show Movies in the app' }));
  expect(await screen.findByText('Movies is hidden from the app.')).toBeInTheDocument();
  expect(table().getByRole('row', { name: /Movies/ })).toHaveTextContent('Hidden');

  fireEvent.click(button('View Movies'));
  const details = screen.getByRole('dialog', { name: 'Movies' });
  expect(details).toHaveTextContent('None, the category is hidden');
  expect(within(details).getByText('River Song')).toBeInTheDocument();
  fireEvent.click(within(details).getByRole('button', { name: 'Edit category' }));
  const form = within(screen.getByRole('dialog', { name: 'Edit category' }));
  fireEvent.change(form.getByRole('textbox', { name: 'Category name' }), { target: { value: 'Films' } });
  fireEvent.click(form.getByRole('button', { name: 'Save category' }));
  expect(await screen.findByText('Category saved.')).toBeInTheDocument();
  expect(names()).toEqual(['Films', 'Web Series', 'Kids Corner']);

  fireEvent.click(button('Delete Kids Corner'));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete this category?' })).getByRole('button', { name: 'Delete category' }));
  await waitFor(() => expect(names()).toEqual(['Films', 'Web Series']));
});

test('saves a new order, and shows why when the backend refuses it', async () => {
  await openCategories();
  fireEvent.click(button('Move Web Series up'));
  expect(names()).toEqual(['Web Series', 'Movies', 'Kids Corner']);
  backend.on('PUT /admin/categories/order', () => { throw refusal(409, 'The categories changed. Reload the page.'); });
  fireEvent.click(button('Save order'));
  expect(await screen.findByRole('alert')).toHaveTextContent('The categories changed. Reload the page.');
  backend.on('PUT /admin/categories/order', null);
  fireEvent.click(button('Save order'));
  expect(await screen.findByText('Category order saved.')).toBeInTheDocument();
  expect(backend.call('PUT', '/admin/categories/order').body).toEqual({ categoryIds: ['c2', 'c1', 'c3'] });
  expect(screen.queryByRole('button', { name: 'Save order' })).not.toBeInTheDocument();
  expect(names()).toEqual(['Web Series', 'Movies', 'Kids Corner']);
});

test('pins titles in their own order', async () => {
  await openCategories();
  fireEvent.click(button('Pin titles in Web Series'));
  const drawer = within(screen.getByRole('dialog', { name: 'Pinned titles' }));
  fireEvent.click(drawer.getByRole('checkbox', { name: /River Song/ }));
  fireEvent.click(drawer.getByRole('checkbox', { name: /Short Rain/ }));
  fireEvent.click(drawer.getByRole('button', { name: 'Order (2)' }));
  fireEvent.click(drawer.getByRole('button', { name: 'Move Short Rain up' }));
  fireEvent.click(drawer.getByRole('button', { name: 'Save pinned titles' }));
  expect(await screen.findByText('Pinned titles saved.')).toBeInTheDocument();
  expect(backend.call('PATCH', '/admin/categories/c2').body).toEqual({ curatedTitleIds: ['t3', 't1'] });
  expect(table().getByRole('row', { name: /Web Series/ })).toHaveTextContent('2 pinned');
});
