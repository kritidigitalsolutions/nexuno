import { ApiError, isDemo, request } from 'shared/api/client';
import { deleteDemoTitle, readDemoTitles, saveDemoTitle } from './data/demoCatalog';

const titlesPath = '/admin/titles';
const mediaPath = '/admin/media';

export const getInitialTitles = () => isDemo ? readDemoTitles() : [];
export const listTitles = signal => isDemo ? Promise.resolve(readDemoTitles()) : request(titlesPath, { signal });

async function serializeMedia(title) {
  const completed = new Map();
  async function resolve(asset) {
    if (!asset) return undefined;
    if (asset.kind === 'url') {
      // Signed PUT URLs, when used, are held by the upload UI only.
      return asset;
    }
    if (asset.kind !== 'local' || !asset.file) throw new Error('Reattach this local file before saving to the backend.');
    if (!completed.has(asset.id)) {
      const body = new FormData();
      body.append('file', asset.file);
      body.append('clientAssetId', asset.id);
      const uploaded = await request(mediaPath, { method: 'POST', body });
      if (typeof uploaded?.url !== 'string' || !uploaded.url.startsWith('https://')) throw new Error('The media endpoint must return an HTTPS playback URL.');
      completed.set(asset.id, { kind: 'url', url: uploaded.url, id: uploaded.id, name: asset.name });
    }
    return completed.get(asset.id);
  }

  const assets = {};
  for (const [slot, asset] of Object.entries(title.assets)) {
    if (asset) assets[slot] = await resolve(asset);
  }
  const episodes = [];
  for (const episode of title.episodes) episodes.push({ ...episode, video: await resolve(episode.video), thumbnail: await resolve(episode.thumbnail) });
  const subtitles = [];
  for (const track of title.subtitles) subtitles.push({ ...track, file: await resolve(track.file) });
  return { ...title, assets, episodes, subtitles };
}

export async function saveTitle(title, original, current) {
  if (isDemo) return saveDemoTitle(title, original);
  const body = await serializeMedia(title);
  const path = original ? `${titlesPath}/${encodeURIComponent(original.id)}` : titlesPath;
  try {
    const saved = await request(path, {
      method: original ? 'PATCH' : 'POST',
      body,
      headers: original?.etag ? { 'If-Match': original.etag } : undefined,
    });
    if (!saved?.id) throw new Error('The backend did not return the saved title.');
    return [saved, ...current.filter(item => item.id !== saved.id)];
  } catch (error) {
    if (error instanceof ApiError && [409, 412].includes(error.status)) {
      throw new ApiError('This title changed on the backend. Reload the catalog before saving.', error.status, 'CONTENT_CONFLICT');
    }
    throw error;
  }
}

export async function deleteTitle(title) {
  if (!title?.id) throw new Error('This title has no catalog ID.');
  if (isDemo) return deleteDemoTitle(title);
  try {
    await request(titlesPath + '/' + encodeURIComponent(title.id), {
      method: 'DELETE',
      headers: title.etag ? { 'If-Match': title.etag } : undefined,
    });
  } catch (error) {
    if (error instanceof ApiError && [409, 412].includes(error.status)) {
      throw new Error('This title changed on the backend. Reload the catalog before deleting.');
    }
    throw error;
  }
}
