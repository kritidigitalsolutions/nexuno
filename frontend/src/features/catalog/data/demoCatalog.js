import { defaultTitles, demoTitles } from './catalogFixtures';
import { commitMedia, removeUnusedMedia } from '../media/localMediaStore';

const catalogKey = 'bhiyu-admin-titles';

function readStoredCatalog() {
  try {
    const saved = JSON.parse(localStorage.getItem(catalogKey));
    if (Array.isArray(saved)) return { titles: saved, removedDemoIds: [] };
    if (Array.isArray(saved?.titles)) return {
      titles: saved.titles,
      removedDemoIds: Array.isArray(saved.removedDemoIds) ? saved.removedDemoIds : [],
    };
  } catch {
    // Demo records are still readable when browser storage is unavailable.
  }
  return { titles: defaultTitles, removedDemoIds: [] };
}

export function readDemoTitles() {
  const { titles, removedDemoIds } = readStoredCatalog();
  return [...titles, ...demoTitles.filter(demo => !removedDemoIds.includes(demo.id) && !titles.some(title => title.id === demo.id))];
}

function writeDemoTitles(titles, removedDemoIds) {
  localStorage.setItem(catalogKey, JSON.stringify(removedDemoIds.length ? { titles, removedDemoIds } : titles));
}

export async function deleteDemoTitle(title) {
  function remove() {
    const current = readDemoTitles();
    const saved = current.find(item => item.id === title.id);
    if (!saved || JSON.stringify(saved) !== JSON.stringify(title)) throw new Error('This title changed in another tab. Reopen it before deleting.');
    const updated = current.filter(item => item.id !== title.id);
    const { removedDemoIds } = readStoredCatalog();
    const hidden = demoTitles.some(item => item.id === title.id) ? [...new Set([...removedDemoIds, title.id])] : removedDemoIds;
    writeDemoTitles(updated, hidden);
    return updated;
  }
  return navigator.locks ? navigator.locks.request('bhiyu-admin-catalog', remove) : remove();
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
      writeDemoTitles(updated, readStoredCatalog().removedDemoIds);
    }
    if (navigator.locks) await navigator.locks.request('bhiyu-admin-catalog', updateCatalog);
    else updateCatalog();
  });
  removeUnusedMedia(previous, updated).catch(() => {});
  return updated;
}
