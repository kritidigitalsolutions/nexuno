import { requestFrom, studioApiUrl } from 'shared/api/client';
import { demoLoginEnabled } from './demoSession';

/**
 * Admin sign-in checked by the backend. The session is the backend's HttpOnly cookie, so this code never
 * sees or stores a token. Used wherever the localhost demo sign-in is off and a backend address is set.
 */
export const serverLoginEnabled = !demoLoginEnabled && Boolean(studioApiUrl);

const call = async (path, options) => (await requestFrom(studioApiUrl, `/admin/auth${path}`, options))?.data;

/** The signed-in admin, or null without a valid session. Throws when the backend cannot answer. */
export async function readAdmin() {
  try {
    return await call('/me');
  } catch (issue) {
    if (issue.status === 401) return null;
    throw issue;
  }
}

/** The admin, or null when the email or password is wrong. Other refusals (locked, disabled) throw. */
export async function signInAdmin(email, password) {
  try {
    return (await call('/login', { method: 'POST', body: { email: email.trim(), password } })).admin;
  } catch (issue) {
    if (issue.status === 401) return null;
    throw issue;
  }
}

export const signOutAdmin = () => call('/logout', { method: 'POST' });

/** Changes the sign-in email and, when `password` is set, the password. Returns the saved email. */
export async function updateAdminCredentials({ email, currentPassword, password }) {
  const { admin } = await call('/credentials', {
    method: 'PUT', body: { email, currentPassword, newPassword: password, confirmPassword: password },
  });
  return admin.email;
}
