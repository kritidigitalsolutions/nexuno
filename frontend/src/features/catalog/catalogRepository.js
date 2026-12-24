import { ApiError, requestFrom, studioApiUrl } from 'shared/api/client';
import { deleteDemoTitle, readDemoTitles, saveDemoTitle } from './data/demoCatalog';

const titlesPath = '/admin/titles';

/**
 * The Content Library reads and saves titles on the Nexuno backend (MongoDB) whenever a backend
 * address is known (REACT_APP_STUDIO_API_URL / REACT_APP_API_BASE_URL, or the local backend on
 * localhost). Only without one does it fall back to the demo catalog stored in this browser.
 */
export const catalogFromBackend = Boolean(studioApiUrl);
const call = async (path, options) => (await requestFrom(studioApiUrl, path, options))?.data;

export const getInitialTitles = () => catalogFromBackend ? [] : readDemoTitles();
export const listTitles = signal => catalogFromBackend ? call(titlesPath, { signal }) : Promise.resolve(readDemoTitles());

/** Titles and the browse categories they can be filed under. */
export async function loadCatalog(signal) {
  const [titles, categories] = await Promise.all([call(titlesPath, { signal }), call('/admin/categories', { signal })]);
  if (!Array.isArray(titles) || !Array.isArray(categories)) throw new Error('The backend returned an unexpected catalog response.');
  return { titles, categories };
}

/** Sends one file to POST /admin/uploads (raw body); returns the title asset. */
async function uploadFile(file, type, name) {
  const query = new URLSearchParams({ type, ...(name && { name: name.slice(0, 160) }) });
  let response;
  try {
    response = await fetch(`${studioApiUrl}/admin/uploads?${query}`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': file.type || 'application/octet-stream' },
      body: file,
    });
  } catch {
    throw new ApiError('The backend is unreachable. The file was not uploaded.');
  }
  const answer = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(answer?.message || `The upload failed (HTTP ${response.status}).`, response.status, answer?.code);
  const asset = answer?.data;
  if (typeof asset?.url !== 'string' || !/^https?:\/\//.test(asset.url)) throw new ApiError('The upload did not return a media URL.');
  return asset;
}

async function serializeMedia(title) {
  const completed = new Map();
  async function resolve(asset, type) {
    if (!asset) return undefined;
    if (asset.kind === 'url') {
      // Signed PUT URLs, when used, are held by the upload UI only.
      return asset;
    }
    if (asset.kind !== 'local' || !asset.file) throw new Error('Reattach this local file before saving to the backend.');
    if (!completed.has(asset.id)) {
      const uploaded = await uploadFile(asset.file, type, asset.name);
      completed.set(asset.id, { kind: 'url', url: uploaded.url, format: uploaded.format, name: asset.name });
    }
    return completed.get(asset.id);
  }

  const assets = {};
  for (const [slot, asset] of Object.entries(title.assets)) {
    if (asset) assets[slot] = await resolve(asset, ['main', 'trailer'].includes(slot) ? 'video' : 'image');
  }
  const episodes = [];
  for (const episode of title.episodes) episodes.push({ ...episode, video: await resolve(episode.video, 'video'), thumbnail: await resolve(episode.thumbnail, 'image') });
  const subtitles = [];
  for (const track of title.subtitles) subtitles.push({ ...track, file: await resolve(track.file, 'subtitle') });
  return { ...title, assets, episodes, subtitles };
}

export async function saveTitle(title, original, current) {
  if (!catalogFromBackend) return saveDemoTitle(title, original);
  const body = await serializeMedia(title);
  const path = original ? `${titlesPath}/${encodeURIComponent(original.id)}` : titlesPath;
  try {
    const saved = await call(path, {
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
  if (!catalogFromBackend) return deleteDemoTitle(title);
  try {
    await call(titlesPath + '/' + encodeURIComponent(title.id), {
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
