import { managementFixtures } from './managementFixtures';

const key = 'bhiyu-admin-management-v1';

export function readManagement() {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    return { ...managementFixtures, ...saved };
  } catch {
    return managementFixtures;
  }
}

export function saveManagement(group, record) {
  const current = readManagement();
  const collection = current[group];
  let value = record;
  if (Array.isArray(collection)) {
    value = record.id ? collection.map(item => item.id === record.id ? record : item)
      : [...collection, { ...record, id: crypto.randomUUID() }];
  }
  const next = { ...current, [group]: value };
  localStorage.setItem(key, JSON.stringify(next));
  return next;
}
