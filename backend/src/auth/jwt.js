import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';

/** JWT `role` claim per session subject, as in the reference backend (`USER` / `ADMIN`). */
export const JWT_ROLES = { user: 'USER', admin: 'ADMIN' };

const ISSUER = 'bhiyu-backend';

/**
 * Signs and verifies access tokens as JWTs (HS256) carrying `{ id, role, sid }`.
 *
 * `sid` links the token to its stored session, so logout, an admin password change and refresh rotation can
 * end an access token before it expires, which a plain stateless JWT cannot.
 */
export function createJwtService({ secret }) {
  if (!secret) throw new Error('A JWT secret is required.');

  return {
    sign({ id, role, sid }, ttlMs) {
      return jwt.sign({ id: String(id), role, sid }, secret, {
        algorithm: 'HS256',
        issuer: ISSUER,
        expiresIn: Math.max(1, Math.floor(ttlMs / 1000)),
        jwtid: randomBytes(8).toString('hex'),
      });
    },

    /** Claims of a token without checking its signature (only used with the stored session hash). */
    decode(token) {
      const payload = jwt.decode(token);
      return payload && typeof payload === 'object' ? payload : null;
    },

    /**
     * Returns the payload of a valid token, `{ expired: true, payload }` for a genuine token that
     * has expired, or null for anything else (bad signature, malformed, wrong issuer).
     */
    verify(token) {
      try {
        return jwt.verify(token, secret, { algorithms: ['HS256'], issuer: ISSUER });
      } catch (error) {
        if (error instanceof jwt.TokenExpiredError) {
          return { expired: true, payload: jwt.decode(token) };
        }
        return null;
      }
    },
  };
}

/** Random secret for local development when JWT_SECRET is not set. Tokens end on restart. */
export const createDevJwtSecret = () => randomBytes(48).toString('base64url');
