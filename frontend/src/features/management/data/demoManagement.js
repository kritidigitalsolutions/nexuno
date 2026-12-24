import { assignCategoryPriorities } from '../categoryLayout';
import { managementFixtures } from './managementFixtures';
import { viewerActivityDemo } from './viewerActivityDemo';
import { subscriptionDates } from '../subscriptionDates';
import { addSiteContent } from './siteContentUpgrade';

const key = 'bhiyu-admin-management-v1';

export function readManagement() {
  try {
    const saved = addSiteContent(JSON.parse(localStorage.getItem(key)));
    const current = { ...managementFixtures, ...saved };
    return { ...current, subscriptions: current.subscriptions.map(subscription => {
      const clean = { ...subscription };
      delete clean.autoRenew;
      return clean;
    }) };
  } catch {
    return managementFixtures;
  }
}

export function saveManagement(group, record) {
  const current = readManagement();
  if (group === 'categoryOrder') {
    const next = { ...current, categories: assignCategoryPriorities(current.categories, record.categoryIds) };
    localStorage.setItem(key, JSON.stringify(next));
    return next;
  }
  if (group === 'changeDemoViewerPlan') {
    const { userId, planId, expectedSubscriptionId } = record;
    if (current.users.find(user => user.id === userId)?.state !== 'Active') throw new Error('Only active accounts can receive a plan.');
    const plan = current.plans.find(item => item.id === planId && item.state === 'Active');
    if (!plan) throw new Error('Choose an active plan.');
    const records = current.subscriptions.filter(item => item.user === userId && ['Active', 'Pending'].includes(item.state));
    const existing = records[0];
    if (records.length > 1 || (existing?.id ?? null) !== expectedSubscriptionId) throw new Error('The subscription changed. Close this form and open it again.');
    if (existing?.plan === planId) throw new Error('Choose a different plan.');
    const dates = subscriptionDates(plan.cycle);
    const value = { ...existing, ...dates, id: existing?.id ?? crypto.randomUUID(), user: userId, plan: planId,
      state: existing?.state ?? 'Active', renewal: '' };
    const subscriptions = existing ? current.subscriptions.map(item => item.id === existing.id ? value : item) : [...current.subscriptions, value];
    const next = { ...current, subscriptions };
    localStorage.setItem(key, JSON.stringify(next));
    return next;
  }
  if (group === 'removeDemoViewerActivity') {
    const { userId, section, entryId } = record;
    if (!current.users.some(user => user.id === userId) || !['downloads', 'watchHistory', 'watchlist'].includes(section) || !entryId) {
      throw new Error('Invalid viewer activity selection.');
    }
    const all = current.viewerActivity ?? {};
    const viewer = all[userId] ?? {};
    const entries = viewer[section] ?? viewerActivityDemo[userId]?.[section] ?? [];
    if (!Array.isArray(entries) || !entries.some(entry => entry?.id === entryId)) throw new Error('This activity entry no longer exists.');
    const next = { ...current, viewerActivity: { ...all, [userId]: { ...viewer, [section]: entries.filter(entry => entry?.id !== entryId) } } };
    localStorage.setItem(key, JSON.stringify(next));
    return next;
  }
  if (group === 'deleteDemoUser') {
    if (!current.users.some(user => user.id === record.id)) throw new Error('This viewer account no longer exists.');
    const next = {
      ...current,
      users: current.users.filter(user => user.id !== record.id),
      subscriptions: current.subscriptions.filter(subscription => subscription.user !== record.id),
    };
    localStorage.setItem(key, JSON.stringify(next));
    return next;
  }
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
