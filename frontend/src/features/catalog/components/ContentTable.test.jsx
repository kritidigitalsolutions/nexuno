import { render, screen, within } from '@testing-library/react';
import ContentTable from './ContentTable';

const title = { id: 1, name: 'Test film', genre: 'Drama, Mystery', language: 'English', type: 'Film', status: 'Draft' };

test('gives the library a dedicated Genres column and handles unset genres', () => {
  render(<ContentTable compact titles={[title, { ...title, id: 2, name: 'Untitled genre', genre: '' }]} />);
  expect(screen.getByRole('columnheader', { name: 'Genres' })).toBeInTheDocument();
  expect(within(screen.getByRole('row', { name: /Test film/ })).getByRole('cell', { name: 'Drama, Mystery' })).toBeInTheDocument();
  expect(within(screen.getByRole('row', { name: /Untitled genre/ })).getByRole('cell', { name: 'Not set' })).toBeInTheDocument();
});

test('keeps the compact Overview metadata without adding a column', () => {
  render(<ContentTable titles={[title]} />);
  expect(screen.queryByRole('columnheader', { name: 'Genres' })).not.toBeInTheDocument();
  expect(screen.getByText('Drama, Mystery')).toBeInTheDocument();
});

test('uses the poster asset in the library and does not fall back to thumbnails', () => {
  const poster = { kind: 'url', url: '/cover-poster.webp' };
  const thumbnail = { kind: 'url', url: '/wide-thumbnail.webp' };
  render(<ContentTable compact titles={[
    { ...title, assets: { poster, thumbnail } },
    { ...title, id: 2, name: 'Missing poster', assets: { thumbnail } },
  ]} />);
  expect(screen.getByRole('row', { name: /Test film/ }).querySelector('img')).toHaveAttribute('src', poster.url);
  expect(screen.getByRole('row', { name: /Missing poster/ }).querySelector('img')).toBeNull();
});
