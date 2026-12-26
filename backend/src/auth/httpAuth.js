import { ForbiddenError, UnauthorizedError } from '../errors/AppError.js';
import { profileRatings } from '../services/profileFields.js';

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

export const USER_REFRESH_COOKIE = 'bhiyu_refresh_token';

/**
 * Set-Cookie value for the app user's refresh token: HttpOnly (never in the response body),
 * only sent to /api/app/auth (refresh-token and logout). Empty token = clear the cookie.
 */
export function userRefreshCookie(token, { maxAgeSeconds, secure }) {
  const parts = [
    `${USER_REFRESH_COOKIE}=${token ? encodeURIComponent(token) : ''}`,
    'Path=/api/app/auth',
    'HttpOnly',
    'SameSite=Strict',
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

/**
 * Who is watching: the account (plan, payments, parental controls), the profile (My List, history),
 * its type (Kids, Teen or Adult) and the age ratings it can see (null = all).
 */
export function viewerOf(request) {
  const { user, profile } = request.auth;
  if (!profile) throw new ForbiddenError('Choose who is watching to continue.', 'PROFILE_REQUIRED');
  return { userId: user.id, profileId: profile.id, profileType: profile.type, ratings: profileRatings(profile.type) };
}

/** The 4-digit parental PIN of the `X-Parental-Pin` header, or ''. */
export const readParentalPin = request => String(request.headers['x-parental-pin'] ?? '').trim();

export const readAdminToken = request =>
  readBearerToken(request) || readCookie(request.headers.cookie, ADMIN_SESSION_COOKIE);

/**
 * Route preHandlers that resolve the caller's session (the reference backend's isAuth / isAdmin).
 * Access tokens are JWTs whose `role` claim must match: USER for app routes, ADMIN for Studio
 * routes. Admin sessions accept the Studio cookie or a Bearer token; app-user sessions accept a
 * Bearer token. A user token never authorizes an admin route.
 */
export function createAuthGuards({ adminAuthService, userAuthService }) {
  const guards = {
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
      const result = token ? await userAuthService.authenticate(token) : null;
      if (result?.expired) {
        throw new UnauthorizedError('Your access token has expired. Use the refresh token to get a new one.', 'TOKEN_EXPIRED');
      }
      if (result?.blocked) {
        throw new ForbiddenError('This account is suspended. Contact support for help.', 'ACCOUNT_SUSPENDED');
      }
      if (!result) {
        throw new UnauthorizedError('Sign in to continue.', 'USER_AUTH_REQUIRED');
      }
      request.auth = { token, user: result.user, profile: result.profile, profileSelected: result.profileSelected };
    },

    /**
     * Public routes that answer for the profile when the app is signed in. No token, or one that is
     * not a session, is a guest; an expired token still asks for a refresh, so a Kids profile is
     * never answered as a guest.
     */
    async optionalUser(request) {
      try {
        await guards.requireUser(request);
      } catch (error) {
        if (error.code !== 'USER_AUTH_REQUIRED') throw error;
      }
    },
  };
  return guards;
}
