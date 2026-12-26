import { ApiError, request } from 'shared/api/client';

const titlesPath = '/admin/titles';
const titlePath = id => `${titlesPath}/${encodeURIComponent(id)}`;
/** The backend refuses a write when somebody else changed the title after it was read. */
const ifUnchanged = title => title?.etag ? { 'If-Match': title.etag } : undefined;

/** All titles, and the browse categories they can be filed under. */
export async function loadCatalog(signal) {
  const [titles, categories] = await Promise.all([request(titlesPath, { signal }), request('/admin/categories', { signal })]);
  if (!Array.isArray(titles) || !Array.isArray(categories)) throw new Error('The backend returned an unexpected catalog response.');
  return { titles, categories };
}

/** One title with its category name and audience totals, for the View panel. */
export const loadTitle = (id, signal) => request(titlePath(id), { signal });

/** Sends one file to the backend; returns the asset to store on the title. */
async function uploadFile({ file, name }, type) {
  const query = new URLSearchParams({ type, ...(name && { name: name.slice(0, 160) }) });
  const asset = await request('/admin/uploads?' + query, { method: 'POST', body: file });
  if (typeof asset?.url !== 'string' || !/^https?:\/\//.test(asset.url)) throw new ApiError('The upload did not return a media URL.');
  return { kind: 'url', url: asset.url, format: asset.format, name };
}

/** The title with every newly chosen file uploaded. A file used in two places is sent once. */
async function withUploadedMedia(title) {
  const uploads = new Map();
  async function upload(asset, type) {
    if (asset?.kind !== 'local') return asset || undefined;
    if (!uploads.has(asset.id)) uploads.set(asset.id, await uploadFile(asset, type));
    return uploads.get(asset.id);
  }

  const assets = {};
  for (const [slot, asset] of Object.entries(title.assets)) {
    if (asset) assets[slot] = await upload(asset, ['main', 'trailer'].includes(slot) ? 'video' : 'image');
  }
  const episodes = [];
  for (const episode of title.episodes) {
    episodes.push({ ...episode, video: await upload(episode.video, 'video'), thumbnail: await upload(episode.thumbnail, 'image') });
  }
  const subtitles = [];
  for (const track of title.subtitles) subtitles.push({ ...track, file: await upload(track.file, 'subtitle') });
  return { ...title, assets, episodes, subtitles };
}

async function send(path, options) {
  try {
    return await request(path, options);
  } catch (error) {
    if (![409, 412].includes(error.status)) throw error;
    throw new ApiError('This title changed on the backend. Reload the catalog and try again.', error.status, 'CONTENT_CONFLICT');
  }
}

/** Creates a title, or saves the changes to `original`. Returns the stored title. */
export async function saveTitle(title, original) {
  const body = await withUploadedMedia(title);
  return send(original ? titlePath(original.id) : titlesPath, { method: original ? 'PATCH' : 'POST', body, headers: ifUnchanged(original) });
}

/** Publishes a title, or hides it as a draft. The backend answers what is missing when it cannot go live. */
export const setTitleStatus = (title, status) => send(titlePath(title.id), { method: 'PATCH', body: { status }, headers: ifUnchanged(title) });

export const deleteTitle = title => send(titlePath(title.id), { method: 'DELETE', headers: ifUnchanged(title) });
