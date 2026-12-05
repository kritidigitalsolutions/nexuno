import { demoContent } from './contentFixtures';

const seedTitles = [
  { id: '1', name: 'Beyond the Dunes', type: 'Film', genre: 'Adventure', language: 'Hindi', status: 'Published', date: '2026-11-28', categoryId: 'movies' },
  { id: '2', name: 'The Monsoon Files', type: 'Series', genre: 'Thriller', language: 'Hindi', status: 'Published', date: '2026-11-24', categoryId: 'series' },
  { id: '3', name: 'Raag of the River', type: 'Documentary', genre: 'Music', language: 'Bengali', status: 'Scheduled', date: '2026-11-21' },
  { id: '4', name: 'Midnight Local', type: 'Film', genre: 'Drama', language: 'Marathi', status: 'Draft', date: '2026-11-18' },
];
const demoTitles = [0, 1].map(index => ({
  ...demoContent(index), id: `demo-${index}`, status: 'Published', date: '2026-11-30', categoryId: 'movies',
}));

export const defaultTitles = [...demoTitles, ...seedTitles];
export { demoTitles };
