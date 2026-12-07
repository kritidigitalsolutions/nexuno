const profileKey = 'bhiyu-admin-profile';
const defaultProfile = { name: 'Bhiyu Studio', email: '', title: '' };

export function readProfile() {
  try {
    const profile = JSON.parse(localStorage.getItem(profileKey));
    return profile?.name ? { ...defaultProfile, ...profile } : defaultProfile;
  } catch {
    return defaultProfile;
  }
}

export function storeProfile(profile) {
  localStorage.setItem(profileKey, JSON.stringify(profile));
}

export function readTheme() {
  try {
    return localStorage.getItem('bhiyu-admin-theme') === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}


export const saveTheme = theme => localStorage.setItem('bhiyu-admin-theme', theme);
