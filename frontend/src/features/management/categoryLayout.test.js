import { assignCategoryPriorities, moveItem, publishedCategoryTitles } from './categoryLayout';

const categories = [
  { id: 'one', order: 7, state: 'Visible', contentMode: 'manual', titleIds: ['c', 'missing', 'b', 'a', 'c'] },
  { id: 'two', order: 2, state: 'Hidden' },
  { id: 'three', order: 9, state: 'Visible' },
];
const titles = [
  { id: 'a', categoryId: 'three', status: 'Published' },
  { id: 'b', categoryId: 'one', status: 'Draft' },
  { id: 'c', categoryId: 'two', status: 'Published' },
];

test('assigns unique contiguous priorities and rejects stale or duplicate lists', () => {
  expect(assignCategoryPriorities(categories, ['three', 'one', 'two']).map(x => x.order)).toEqual([2, 3, 1]);
  expect(() => assignCategoryPriorities(categories, ['one', 'one', 'three'])).toThrow(/changed/);
  expect(moveItem(['one', 'two'], 0, -1)).toEqual(['one', 'two']);
});

test('keeps curated sequence, excludes drafts and allows shared titles', () => {
  expect(publishedCategoryTitles(categories[0], titles).map(title => title.id)).toEqual(['c', 'a']);
  expect(publishedCategoryTitles(categories[2], titles).map(title => title.id)).toEqual(['a']);
});
