import { defaultTitles, demoTitles } from './catalogFixtures';
import { commitMedia, removeUnusedMedia } from '../media/localMediaStore';

const catalogKey = 'bhiyu-admin-titles';

export function readDemoTitles() {
  try {
    const saved = JSON.parse(localStorage.getItem(catalogKey));
    if (Array.isArray(saved)) return [...saved, ...demoTitles.filter(demo => !saved.some(title => title.id === demo.id))];
  } catch {
    // Demo records are still readable when browser storage is unavailable.
  }
  return defaultTitles;
}

export async function saveDemoTitle(title, original) {
  let previous;
  let updated;
  await commitMedia(title, async saved => {
    function updateCatalog() {
      const current = readDemoTitles();
      previous = current.find(item => item.id === saved.id);
      if (original && JSON.stringify(previous) !== JSON.stringify(original)) {
        const error = new Error('This title changed in another tab. Reopen it before saving.');
        error.code = 'CONTENT_CONFLICT';
        throw error;
      }
      updated = [saved, ...current.filter(item => item.id !== saved.id)];
      localStorage.setItem(catalogKey, JSON.stringify(updated));
    }
    if (navigator.locks) await navigator.locks.request('bhiyu-admin-catalog', updateCatalog);
    else updateCatalog();
  });
  removeUnusedMedia(previous, updated).catch(() => {});
  return updated;
}
