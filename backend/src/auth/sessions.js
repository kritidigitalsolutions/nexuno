import { createSessionToken, sha256 } from './crypto.js';
import { JWT_ROLES } from './jwt.js';

/**
 * Issues and resolves bearer sessions.
 *
 * The access token is a JWT `{ id, role }` signed with JWT_SECRET (the reference backend's
 * technique). Its SHA-256 hash is also stored with the session, so logout, an admin password change and
 * refresh rotation end it before it expires.
 *
 * With `refreshTtlMs` a session also gets an opaque refresh token (only its hash is stored). The
 * access token expires first; the refresh token then gets a new access token and a new refresh
 * token (rotation), and the old pair stops working.
 */
export function createSessionService(store, { jwt, now = () => Date.now() } = {}) {
  if (!jwt) throw new Error('createSessionService needs a JWT service.');

  function newTokens(subjectType, subjectId, accessTtlMs, refreshTtlMs) {
    const token = jwt.sign({ id: subjectId, role: JWT_ROLES[subjectType] }, accessTtlMs);
    const expiresAt = new Date(now() + accessTtlMs);
    const tokens = { token, tokenType: 'Bearer', expiresAt: expiresAt.toISOString() };
    const record = { tokenHash: sha256(token), expiresAt, purgeAt: expiresAt };

    if (refreshTtlMs) {
      const refreshToken = createSessionToken();
      const refreshExpiresAt = new Date(now() + refreshTtlMs);
      tokens.refreshToken = refreshToken;
      tokens.refreshExpiresAt = refreshExpiresAt.toISOString();
      record.refreshTokenHash = sha256(refreshToken);
      record.refreshExpiresAt = refreshExpiresAt;
      record.purgeAt = new Date(Math.max(expiresAt.getTime(), refreshExpiresAt.getTime()));
    }
    return { tokens, record };
  }

  /** Stored session for a token whose JWT claims match the expected subject type. */
  async function findSession(subjectType, token, claims) {
    if (!claims || claims.role !== JWT_ROLES[subjectType]) return null;
    const session = await store.findSessionByHash(sha256(token));
    if (!session || session.subjectType !== subjectType || String(session.subjectId) !== String(claims.id)) return null;
    return session;
  }

  return {
    async issue(subjectType, subjectId, ttlMs, { userAgent } = {}, { refreshTtlMs } = {}) {
      const { tokens, record } = newTokens(subjectType, subjectId, ttlMs, refreshTtlMs);
      await store.createSession({
        ...record,
        subjectType,
        subjectId: String(subjectId),
        userAgent: String(userAgent || '').slice(0, 300),
      });
      return tokens;
    },

    /**
     * Returns the session for a live access token, `{ accessExpired: true }` when the access token
     * has expired but the session can still be refreshed, or null.
     */
    async resolve(subjectType, token) {
      if (!token) return null;
      const verified = jwt.verify(token);
      if (!verified) {
        // Signed with an earlier JWT_SECRET (a restart without JWT_SECRET, or a changed secret).
        // The stored hash proves this server issued it, so let the app use its refresh token
        // (401 TOKEN_EXPIRED) instead of signing the user out.
        const session = await findSession(subjectType, token, jwt.decode?.(token));
        const refreshable = session?.refreshTokenHash && new Date(session.refreshExpiresAt).getTime() > now();
        return refreshable ? { accessExpired: true } : null;
      }
      const session = await findSession(subjectType, token, verified.expired ? verified.payload : verified);
      if (!session) return null;
      if (new Date(session.purgeAt ?? session.expiresAt).getTime() <= now()) {
        await store.deleteSessionByHash(session.tokenHash);
        return null;
      }
      if (verified.expired || new Date(session.expiresAt).getTime() <= now()) return { accessExpired: true };
      return session;
    },

    /**
     * Exchanges a refresh token for a new access token and refresh token. Returns null when the
     * refresh token is unknown, already used or expired.
     */
    async refresh(subjectType, refreshToken, accessTtlMs, refreshTtlMs) {
      if (!refreshToken) return null;
      const refreshTokenHash = sha256(refreshToken);
      const session = await store.findSessionByRefreshHash(refreshTokenHash);
      if (!session || session.subjectType !== subjectType) return null;
      if (new Date(session.refreshExpiresAt).getTime() <= now()) {
        await store.deleteSessionByHash(session.tokenHash);
        return null;
      }
      const { tokens, record } = newTokens(subjectType, session.subjectId, accessTtlMs, refreshTtlMs);
      // Atomic: if two requests use the same refresh token, only one gets new tokens.
      const rotated = await store.rotateSession(refreshTokenHash, record);
      return rotated ? { ...tokens, subjectId: session.subjectId } : null;
    },

    /** Remembers the profile selected on this session; a token refresh keeps it. */
    async setProfile(token, profileId) {
      await store.updateSession(sha256(token), { profileId });
    },

    async revoke(token) {
      if (token) await store.deleteSessionByHash(sha256(token));
    },

    async revokeByRefreshToken(refreshToken) {
      const session = refreshToken ? await store.findSessionByRefreshHash(sha256(refreshToken)) : null;
      if (session) await store.deleteSessionByHash(session.tokenHash);
    },

    /** Ends every session of a subject, optionally keeping the caller's own session. */
    async revokeAll(subjectType, subjectId, keepToken) {
      await store.deleteSessionsForSubject(subjectType, String(subjectId), keepToken ? sha256(keepToken) : undefined);
    },
  };
}
