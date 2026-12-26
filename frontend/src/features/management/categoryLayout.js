export function categoriesByPriority(categories) {
  return [...categories].sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
}

export function moveItem(items, index, step) {
  const nextIndex = index + step;
  if (index < 0 || index >= items.length || nextIndex < 0 || nextIndex >= items.length) return items;
  const next = [...items];
  [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
  return next;
}

/** The titles chosen to come first in a category, in their order. */
export function pinnedTitles(category, titles) {
  const byId = new Map(titles.map(title => [title.id, title]));
  return (category.curatedTitleIds || []).map(id => byId.get(id)).filter(Boolean);
}

/** A category's row as the app builds it: the pinned titles, then the other titles filed under the category. */
export function categoryTitles(category, titles) {
  const pinned = pinnedTitles(category, titles);
  return [...pinned, ...titles.filter(title => title.categoryId === category.id && !pinned.includes(title))];
}

export function publishedCategoryTitles(category, titles) {
  return categoryTitles(category, titles).filter(title => title.status === 'Published');
}
