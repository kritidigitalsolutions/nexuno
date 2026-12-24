const profileKey = 'bhiyu-admin-profile';
const defaultProfile = { name: 'Nexuno Studio', email: '', title: '' };

export function readProfile() {
  try {
    const profile = JSON.parse(localStorage.getItem(profileKey));
    if (!profile?.name) return defaultProfile;
    // The default name before the rebrand; a name the admin chose is kept.
    const name = profile.name === 'Bhiyu Studio' ? defaultProfile.name : profile.name;
    return { ...defaultProfile, ...profile, name };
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
