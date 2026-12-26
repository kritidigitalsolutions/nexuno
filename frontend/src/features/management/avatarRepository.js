import { request } from 'shared/api/client';
import { readDataUrl } from 'shared/lib/files';

/** Avatars are saved on the Nexuno backend (the app's avatar picker reads them from there). */
export const maxAvatarBytes = 5 * 1024 * 1024;

export const listAvatars = signal => request('/admin/avatars', { signal });
/** Shows the avatar in the app's picker, or hides it. */
export const setAvatarStatus = (id, status) => request(`/admin/avatars/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status } });
export const deleteAvatar = id => request(`/admin/avatars/${encodeURIComponent(id)}`, { method: 'DELETE' });

/** Creates or updates an avatar. A local file is uploaded; otherwise a changed link is sent. */
export async function saveAvatar(values, previous) {
  const body = {
    name: values.name.trim(),
    category: values.category,
    status: values.status,
    sortOrder: Number(values.sortOrder) || 0,
  };
  const file = values.artwork?.kind === 'local' ? values.artwork.file : null;
  if (file) {
    if (file.size > maxAvatarBytes) throw new Error('Choose an image of 5 MB or less.');
    body.image = await readDataUrl(file);
  } else if (values.imageUrl && values.imageUrl !== previous?.imageUrl) {
    body.imageUrl = values.imageUrl.trim();
  }
  if (!previous && !body.image && !body.imageUrl) throw new Error('Upload artwork or enter an HTTPS artwork URL.');
  return request(previous ? `/admin/avatars/${encodeURIComponent(previous.id)}` : '/admin/avatars', {
    method: previous ? 'PATCH' : 'POST',
    body,
  });
}
