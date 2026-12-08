import { isDemo } from 'shared/api/client';

// Local development UI only. Not a production authentication boundary.
export const demoLoginEnabled = isDemo && process.env.NODE_ENV !== 'production' &&
  ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
export const demoSessionKey = 'bhiyu-local-demo-session';
const sessionLifetime = 8 * 60 * 60 * 1000;
const credentialKey = 'bhiyu-local-demo-credentials';
const defaultEmail = 'admin@gmail.com';
const defaultPassword = process.env.NODE_ENV === 'production' ? '' : '123456';

export function demoSessionExpiry() {
  if (!demoLoginEnabled) return 0;
  try {
    const expiry = Number(localStorage.getItem(demoSessionKey));
    return Number.isSafeInteger(expiry) && expiry > Date.now() ? expiry : 0;
  } catch {
    return 0;
  }
}

export function startDemoSession() {
  if (!demoLoginEnabled) return false;
  localStorage.setItem(demoSessionKey, String(Date.now() + sessionLifetime));
  return Boolean(demoSessionExpiry());
}

export function endDemoSession() {
  localStorage.removeItem(demoSessionKey);
}

function readCredentials() {
  try { return JSON.parse(localStorage.getItem(credentialKey)); }
  catch { return null; }
}

function hex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function passwordDigest(password, salt) {
  const bytes = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', bytes.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: Uint8Array.from(salt), hash: 'SHA-256', iterations: 600000 }, key, 256);
  return hex(new Uint8Array(bits));
}

export function readDemoAdminEmail() {
  return demoLoginEnabled ? readCredentials()?.email || defaultEmail : '';
}

export function demoLoginDefaults() {
  if (process.env.NODE_ENV === 'production' || !demoLoginEnabled) return {};
  const saved = readCredentials();
  return { email: saved?.email || defaultEmail, password: saved ? '' : defaultPassword };
}

export async function matchesDemoCredentials(email, password) {
  if (process.env.NODE_ENV === 'production' || !demoLoginEnabled) return false;
  const saved = readCredentials();
  if (!saved) return email.trim().toLowerCase() === defaultEmail && password === defaultPassword;
  if (email.trim().toLowerCase() !== saved.email) return false;
  return (await passwordDigest(password, saved.salt)) === saved.digest;
}

export async function updateDemoCredentials({ email, currentPassword, password }) {
  if (!demoLoginEnabled) throw new Error('Admin login changes are not available here.');
  const nextEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail) || nextEmail.length > 254) {
    throw new Error('Enter a valid admin email address.');
  }
  if (password && password.length < 8) throw new Error('Use at least 8 characters for the new password.');
  if (!crypto.subtle) throw new Error('Credential changes require localhost or a secure browser connection.');
  const savedEmail = readDemoAdminEmail();
  if (!(await matchesDemoCredentials(savedEmail, currentPassword))) {
    throw new Error('The current password is incorrect.');
  }
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)));
  const digest = await passwordDigest(password || currentPassword, salt);
  localStorage.setItem(credentialKey, JSON.stringify({ email: nextEmail, salt, digest }));
  return nextEmail;
}
