export function orderBanners(rows) {
  return rows.map((row, index) => ({ ...row, priority: index + 1 }));
}

export function placeBanner(rows, record) {
  const next = rows.filter(row => row.id !== record.id);
  const rank = Number(record.priority);
  if (!Number.isInteger(rank) || rank < 1 || rank > next.length + 1) {
    throw new Error('Choose a valid banner priority.');
  }
  next.splice(rank - 1, 0, record);
  return orderBanners(next);
}
