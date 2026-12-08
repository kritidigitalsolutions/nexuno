import { UnauthorizedError } from '../errors/AppError.js';

export const ADMIN_SESSION_COOKIE = 'bhiyu_admin_session';

/**
 * Reads a single cookie value from a raw Cookie header.
 */
export function readCookie(cookieHeader, name) {
  if (!cookieHeader) return null;
  for (const part of String(cookieHeader).split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim()) || null;
      } catch {
        return null;
      }
    }
  }
  return null;
}

/**
 * Builds a Set-Cookie header value for the admin session cookie (HttpOnly, SameSite=Lax, scoped to /api).
 */
export function adminSessionCookie(token, { maxAgeSeconds, secure }) {
  const parts = [
    `${ADMIN_SESSION_COOKIE}=${token ? encodeURIComponent(token) : ''}`,
    'Path=/api',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${token ? Math.max(0, Math.floor(maxAgeSeconds)) : 0}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

/**
 * Extracts a token from an `Authorization: Bearer <token>` header.
 */
export function readBearerToken(request) {
  const match = /^Bearer\s+(\S+)\s*$/i.exec(request.headers.authorization || '');
  return match ? match[1] : null;
}

export const readAdminToken = request =>
  readBearerToken(request) || readCookie(request.headers.cookie, ADMIN_SESSION_COOKIE);

/**
 * Route preHandlers that resolve the caller's session. Admin sessions accept the Studio cookie or a
 * Bearer token; app-user sessions accept a Bearer token. Sessions are typed, so a user token never
 * authorizes an admin route.
 */
export function createAuthGuards({ adminAuthService, userAuthService }) {
  return {
    async requireAdmin(request) {
      const token = readAdminToken(request);
      const admin = token ? await adminAuthService.authenticate(token) : null;
      if (!admin) {
        throw new UnauthorizedError('Sign in to the Studio Panel to continue.', 'ADMIN_AUTH_REQUIRED');
      }
      request.auth = { token, admin };
    },

    async requireUser(request) {
      const token = readBearerToken(request);
      const user = token ? await userAuthService.authenticate(token) : null;
      if (!user) {
        throw new UnauthorizedError('Your session has expired. Sign in to continue.', 'USER_AUTH_REQUIRED');
      }
      request.auth = { token, user };
    },
  };
}
