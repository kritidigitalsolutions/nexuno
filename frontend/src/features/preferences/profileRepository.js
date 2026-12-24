import { isDemo, request } from 'shared/api/client';
import { readProfile, storeProfile } from './preferencesStore';

export const getInitialProfile = () => isDemo ? readProfile() : { name: 'Nexuno Studio', email: '', title: '' };
export const loadProfile = signal => isDemo ? Promise.resolve(readProfile()) : request('/admin/profile', { signal });
export async function saveProfile(profile) {
  if (!isDemo) {
    const saved = await request('/admin/profile', { method: 'PUT', body: profile });
    if (typeof saved?.name !== 'string' || !saved.name.trim()) throw new Error('The backend did not return the saved profile.');
    return saved;
  }
  storeProfile(profile);
  return profile;
}
