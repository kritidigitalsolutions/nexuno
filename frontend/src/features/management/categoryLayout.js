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

export function assignCategoryPriorities(categories, categoryIds) {
  const positions = new Map(categoryIds.map((id, index) => [id, index + 1]));
  if (positions.size !== categories.length || categoryIds.length !== categories.length ||
      categories.some(category => !positions.has(category.id))) {
    throw new Error('The category list changed. Reset the order and try again.');
  }
  return categories.map(category => ({ ...category, order: positions.get(category.id) }));
}

// App shelves do not change the title's primary catalog category.
export function categoryTitles(category, titles) {
  if (category.contentMode !== 'manual') return category.id ? titles.filter(title => title.categoryId === category.id) : [];
  const byId = new Map(titles.map(title => [title.id, title]));
  return [...new Set(category.titleIds || [])].map(id => byId.get(id)).filter(Boolean);
}

export function publishedCategoryTitles(category, titles) {
  return categoryTitles(category, titles).filter(title => title.status === 'Published');
}
