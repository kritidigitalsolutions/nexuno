import { createSessionToken, sha256 } from './crypto.js';

/**
 * Issues and resolves opaque bearer sessions. Tokens are returned once; only their SHA-256 hash is
 * stored, so a leaked database cannot be replayed as live sessions. Logout deletes the session.
 */
export function createSessionService(store, { now = () => Date.now() } = {}) {
  return {
    async issue(subjectType, subjectId, ttlMs, { userAgent } = {}) {
      const token = createSessionToken();
      const expiresAt = new Date(now() + ttlMs);
      await store.createSession({
        tokenHash: sha256(token),
        subjectType,
        subjectId: String(subjectId),
        expiresAt,
        userAgent: String(userAgent || '').slice(0, 300),
      });
      return { token, tokenType: 'Bearer', expiresAt: expiresAt.toISOString() };
    },

    async resolve(subjectType, token) {
      if (!token) return null;
      const tokenHash = sha256(token);
      const session = await store.findSessionByHash(tokenHash);
      if (!session || session.subjectType !== subjectType) return null;
      if (new Date(session.expiresAt).getTime() <= now()) {
        await store.deleteSessionByHash(tokenHash);
        return null;
      }
      return session;
    },

    async revoke(token) {
      if (token) await store.deleteSessionByHash(sha256(token));
    },

    /** Ends every session of a subject, optionally keeping the caller's own session. */
    async revokeAll(subjectType, subjectId, keepToken) {
      await store.deleteSessionsForSubject(subjectType, String(subjectId), keepToken ? sha256(keepToken) : undefined);
    },
  };
}
