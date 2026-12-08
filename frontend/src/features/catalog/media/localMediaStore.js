function openFiles() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('bhiyu-content-assets', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

async function runFileTransaction(mode, callback) {
  const database = await openFiles();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction('files', mode);
      const result = callback(transaction.objectStore('files'));
      transaction.oncomplete = () => resolve(result?.result);
      transaction.onabort = transaction.onerror = () => reject(transaction.error || new Error('Could not access local media.'));
    });
  } finally {
    database.close();
  }
}

export const readFile = id => runFileTransaction('readonly', store => store.get(id));

export async function commitArtwork(asset, commit) {
  if (!asset?.file) return commit(asset);
  const { file, ...reference } = asset;
  await runFileTransaction('readwrite', store => store.put(file, reference.id));
  try {
    return await commit(reference);
  } catch (issue) {
    await runFileTransaction('readwrite', store => store.delete(reference.id)).catch(() => {});
    throw issue;
  }
}

export async function commitMedia(content, commit) {
  const writes = new Map();
  function convert(asset) {
    if (!asset?.file) return asset;
    const { file, ...reference } = asset;
    writes.set(reference.id, file);
    return reference;
  }
  const saved = {
    ...content,
    assets: Object.fromEntries(Object.entries(content.assets).filter(([, asset]) => asset).map(([slot, asset]) => [slot, convert(asset)])),
    episodes: content.episodes.map(episode => ({ ...episode, video: convert(episode.video), thumbnail: convert(episode.thumbnail) })),
    subtitles: content.subtitles.map(track => ({ ...track, file: convert(track.file) })),
  };
  if (writes.size) await runFileTransaction('readwrite', store => writes.forEach((file, id) => store.put(file, id)));
  try {
    await commit(saved);
  } catch (error) {
    if (writes.size) await runFileTransaction('readwrite', store => writes.forEach((file, id) => store.delete(id))).catch(() => {});
    throw error;
  }
}

export function localMediaIds(content) {
  return [
    ...Object.values(content?.assets || {}),
    ...(content?.episodes || []).flatMap(episode => [episode.video, episode.thumbnail]),
    ...(content?.subtitles || []).map(track => track.file),
  ].filter(asset => asset?.kind === 'local').map(asset => asset.id);
}

export async function removeUnusedMedia(previous, titles) {
  const active = new Set(titles.flatMap(localMediaIds));
  const unused = localMediaIds(previous).filter(id => !active.has(id));
  if (unused.length) await runFileTransaction('readwrite', store => unused.forEach(id => store.delete(id)));
}
