/** Lists of backend records, each with an `id`. */
export const withRecord = (list, record) => list.some(item => item.id === record.id)
  ? list.map(item => item.id === record.id ? record : item) : [record, ...list];

export const withoutRecord = (list, id) => list.filter(item => item.id !== id);
