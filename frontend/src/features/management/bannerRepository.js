import { request } from 'shared/api/client';
import { readDataUrl } from 'shared/lib/files';

/** Banners are saved on the Nexuno backend; the app's home carousel reads GET /api/app/banners. */
export const maxBannerBytes = 10 * 1024 * 1024;

export const listBanners = signal => request('/admin/banners', { signal });
/** Backend titles a banner can open. */
export const listBannerTitles = signal => request('/admin/titles', { signal });
/** Shows the banner in the app, or hides it. */
export const setBannerStatus = (id, status) => request(`/admin/banners/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status } });
export const deleteBanner = id => request(`/admin/banners/${encodeURIComponent(id)}`, { method: 'DELETE' });

/** Creates or updates a banner. A local file is uploaded; otherwise a changed link is sent. */
export async function saveBanner(values, previous) {
  const linkType = values.linkType || 'none';
  const body = {
    name: values.name.trim(),
    headline: (values.headline || '').trim(),
    status: values.status,
    audience: values.audience,
    priority: Number(values.priority) || undefined,
    linkType,
    contentId: linkType === 'content' ? values.contentId || null : null,
    linkUrl: linkType === 'url' ? (values.linkUrl || '').trim() : null,
  };
  if (linkType === 'content' && !body.contentId) throw new Error('Choose the title this banner opens.');
  if (linkType === 'url' && !body.linkUrl) throw new Error('Enter the HTTPS link this banner opens.');
  const file = values.artwork?.kind === 'local' ? values.artwork.file : null;
  if (file) {
    if (file.size > maxBannerBytes) throw new Error('Choose an image of 10 MB or less.');
    body.image = await readDataUrl(file);
  } else if (values.imageUrl && values.imageUrl !== previous?.imageUrl) {
    body.imageUrl = values.imageUrl.trim();
  }
  if (!previous && !body.image && !body.imageUrl) throw new Error('Upload artwork or enter an HTTPS artwork URL.');
  return request(previous ? `/admin/banners/${encodeURIComponent(previous.id)}` : '/admin/banners', {
    method: previous ? 'PATCH' : 'POST',
    body,
  });
}
