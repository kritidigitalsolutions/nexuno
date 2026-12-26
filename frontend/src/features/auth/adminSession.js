import { apiUrl, request } from 'shared/api/client';

/**
 * The one admin sign-in of the panel, checked by the backend. The session is the backend's HttpOnly
 * cookie, so this code never sees or stores a token.
 */
export const canSignIn = Boolean(apiUrl);

/** The signed-in admin, or null without a valid session. Throws when the backend cannot answer. */
export async function readAdmin() {
  try {
    return await request('/admin/auth/me');
  } catch (issue) {
    if (issue.status === 401) return null;
    throw issue;
  }
}

/** The admin, or null when the email or password is wrong. Other refusals (locked, disabled) throw. */
export async function signInAdmin(email, password) {
  try {
    return (await request('/admin/auth/login', { method: 'POST', body: { email: email.trim(), password } })).admin;
  } catch (issue) {
    if (issue.status === 401) return null;
    throw issue;
  }
}

export const signOutAdmin = () => request('/admin/auth/logout', { method: 'POST' });

/** Changes the admin's name, sign-in email and, when `password` is set, the password. Returns the saved admin. */
export async function updateAdmin({ name, email, currentPassword, password }) {
  const { admin } = await request('/admin/auth/credentials', {
    method: 'PUT', body: { name, email, currentPassword, newPassword: password, confirmPassword: password },
  });
  return admin;
}
