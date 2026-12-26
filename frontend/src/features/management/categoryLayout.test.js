import { categoriesByPriority, categoryTitles, moveItem, pinnedTitles, publishedCategoryTitles } from './categoryLayout';

const pinned = { id: 'one', order: 7, curatedTitleIds: ['c', 'missing', 'a'] };
const plain = { id: 'three', order: 2, curatedTitleIds: [] };
const titles = [
  { id: 'a', categoryId: 'three', status: 'Published' },
  { id: 'b', categoryId: 'one', status: 'Draft' },
  { id: 'c', categoryId: 'one', status: 'Published' },
];
const ids = rows => rows.map(row => row.id);

test('lists categories by their order and moves one step at a time', () => {
  expect(ids(categoriesByPriority([pinned, plain]))).toEqual(['three', 'one']);
  expect(moveItem(['one', 'two'], 1, -1)).toEqual(['two', 'one']);
  expect(moveItem(['one', 'two'], 0, -1)).toEqual(['one', 'two']);
});

test('puts pinned titles first, then the other titles of the category', () => {
  expect(ids(pinnedTitles(pinned, titles))).toEqual(['c', 'a']);
  expect(ids(categoryTitles(pinned, titles))).toEqual(['c', 'a', 'b']);
  expect(ids(categoryTitles(plain, titles))).toEqual(['a']);
  expect(ids(publishedCategoryTitles(pinned, titles))).toEqual(['c', 'a']);
});
