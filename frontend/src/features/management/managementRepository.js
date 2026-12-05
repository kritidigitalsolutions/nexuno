import { isDemo, request } from 'shared/api/client';
import { readManagement, saveManagement } from './data/demoManagement';
import { managementFixtures } from './data/managementFixtures';

const collections = {
  pages: 'company-pages', plans: 'plans', users: 'users', subscriptions: 'subscriptions',
  categories: 'categories', notifications: 'notifications', faqs: 'faqs', tickets: 'support-tickets',
};
const singletons = { company: 'company', gateway: 'payment-gateway', settings: 'settings' };

export function getInitialManagement() {
  if (isDemo) return readManagement();
  return Object.fromEntries(Object.entries(managementFixtures).map(([key, value]) => [key, Array.isArray(value) ? [] : {}]));
}

export const loadManagement = signal => isDemo ? Promise.resolve(readManagement()) : request('/admin/console', { signal });

export async function saveManagementRecord(group, record) {
  if (isDemo) return { snapshot: saveManagement(group, record) };
  if (singletons[group]) {
    const saved = await request(`/admin/${singletons[group]}`, { method: 'PUT', body: record });
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('The backend did not return the saved settings.');
    return { record: saved };
  }
  const resource = collections[group];
  if (!resource) throw new Error('Unknown admin resource.');
  const saved = await request(`/admin/${resource}${record.id ? `/${encodeURIComponent(record.id)}` : ''}`, {
    method: record.id ? 'PATCH' : 'POST', body: record,
  });
  if (!saved?.id) throw new Error('The backend did not return the saved record.');
  return { record: saved };
}

export function applyManagementRecord(current, group, result) {
  if (result.snapshot) return result.snapshot;
  const { record } = result;
  const previous = current[group];
  let value = record;
  if (Array.isArray(previous)) {
    value = previous.some(item => item.id === record.id)
      ? previous.map(item => item.id === record.id ? record : item)
      : [...previous, record];
  }
  return { ...current, [group]: value };
}
