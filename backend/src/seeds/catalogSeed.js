import { Category } from '../models/Category.js';
import { Plan } from '../models/Plan.js';

/** Studio Panel defaults (frontend managementFixtures): home categories and the three plans. */
export const DEFAULT_CATEGORIES = [
  { name: 'Movies', slug: 'movies', description: 'Feature films and short films.', priority: 1 },
  { name: 'Web Series', slug: 'web-series', description: 'Season-based and episodic titles.', priority: 2 },
  { name: 'Originals', slug: 'originals', description: 'Nexuno original titles.', priority: 3 },
  { name: 'Comedy', slug: 'comedy', description: 'Comedy films and series.', priority: 4 },
];

export const DEFAULT_PLANS = [
  { name: 'Basic', price: 149, cycle: 'monthly', durationDays: 30, videoQuality: '720p', screens: 1, devices: 1, downloads: false, kidsProfiles: false, sortOrder: 1, description: 'For individual viewing.', features: ['HD Streaming (720p)', 'Watch on 1 device'] },
  { name: 'Premium', price: 299, cycle: 'monthly', durationDays: 30, videoQuality: '1080p', screens: 2, devices: 3, downloads: true, kidsProfiles: false, sortOrder: 2, isRecommended: true, description: 'For watching across multiple devices.', features: ['Full HD Streaming (1080p)', '2 screens at a time', 'Offline downloads'] },
  { name: 'Family', price: 449, cycle: 'monthly', durationDays: 30, videoQuality: '4K', screens: 4, devices: 6, downloads: true, kidsProfiles: true, sortOrder: 3, description: 'For shared and kids profiles.', features: ['4K Ultra HD Streaming', '4 screens at a time', 'Offline downloads', 'Dedicated kids profiles'] },
];

/**
 * Adds the default categories and plans when their collections are empty, so a new database has
 * home tabs and plans to show. Existing data is never changed.
 */
export async function seedCatalogData() {
  const [categories, plans] = await Promise.all([Category.estimatedDocumentCount(), Plan.estimatedDocumentCount()]);
  const result = { categoriesCreated: 0, plansCreated: 0 };
  if (!categories) result.categoriesCreated = (await Category.insertMany(DEFAULT_CATEGORIES)).length;
  if (!plans) result.plansCreated = (await Plan.insertMany(DEFAULT_PLANS)).length;
  return result;
}
