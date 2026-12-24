import { requestFrom, studioApiUrl } from 'shared/api/client';

/**
 * Studio pages that already save to the Nexuno backend (Avatars, Banners) while the rest of the
 * Studio runs as the local demo. Responses are `{ success, data }`; these helpers return `data`.
 */
export const backendUrl = studioApiUrl;

export const callBackend = async (path, options) => (await requestFrom(backendUrl, path, options))?.data;

export const signInToBackend = (email, password) => callBackend('/admin/auth/login', { method: 'POST', body: { email, password } });

export function readDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}
