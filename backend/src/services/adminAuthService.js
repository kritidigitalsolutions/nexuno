import { burnPasswordCheck, hashPassword, needsRehash, verifyPassword } from '../auth/crypto.js';
import {
  ConflictError,
  ForbiddenError,
  TooManyRequestsError,
  UnauthorizedError,
  ValidationError,
} from '../errors/AppError.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const ADMIN_PASSWORD_MIN_LENGTH = 8;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

const normalizeEmail = value => String(value || '').trim().toLowerCase();
const toIso = value => (value ? new Date(value).toISOString() : null);

export function formatAdmin(admin) {
  return {
    id: String(admin.id),
    name: admin.name || 'Nexuno Studio',
    email: admin.email,
    role: admin.role,
    status: admin.status,
    lastLoginAt: toIso(admin.lastLoginAt),
    createdAt: toIso(admin.createdAt),
  };
}

/**
 * Studio Panel admin authentication: email/password sign-in, session lookup, sign-out, and
 * changing the admin sign-in email/password (Profile → Admin sign-in).
 */
export function createAdminAuthService({ store, sessions, sessionTtlMs, now = () => Date.now() }) {
  async function issueSession(admin, meta) {
    const session = await sessions.issue('admin', admin.id, sessionTtlMs, meta);
    return { ...session, admin: formatAdmin(admin) };
  }

  return {
    sessionTtlMs,

    /**
     * Creates the first admin from configuration when no admin exists yet. Never overwrites.
     */
    async ensureBootstrapAdmin({ email, password, name } = {}) {
      const cleanEmail = normalizeEmail(email);
      if (!cleanEmail || !password) return { created: false };
      if ((await store.countAdmins()) > 0) return { created: false };
      await store.createAdmin({
        email: cleanEmail,
        name: String(name || 'Nexuno Studio').trim(),
        role: 'super_admin',
        passwordHash: await hashPassword(password),
        status: 'active',
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: null,
        passwordChangedAt: null,
      });
      return { created: true, email: cleanEmail };
    },

    async login({ email, password }, meta = {}) {
      const cleanEmail = normalizeEmail(email);
      const admin = cleanEmail ? await store.findAdminByEmail(cleanEmail) : null;
      if (!admin) {
        await burnPasswordCheck(password);
        throw new UnauthorizedError('That email or password does not match. Try again.', 'INVALID_CREDENTIALS');
      }
      if (admin.status !== 'active') {
        throw new ForbiddenError('This admin account is disabled.', 'ADMIN_DISABLED');
      }

      const lockedUntil = admin.lockedUntil ? new Date(admin.lockedUntil).getTime() : 0;
      if (lockedUntil > now()) {
        const retryAfterSeconds = Math.ceil((lockedUntil - now()) / 1000);
        throw new TooManyRequestsError(
          `Too many failed sign-in attempts. Try again in ${Math.ceil(retryAfterSeconds / 60)} minutes.`,
          'ADMIN_LOCKED',
          { retryAfterSeconds }
        );
      }

      if (!(await verifyPassword(password, admin.passwordHash))) {
        const attempts = (admin.failedLoginAttempts || 0) + 1;
        await store.updateAdmin(
          admin.id,
          attempts >= MAX_FAILED_ATTEMPTS
            ? { failedLoginAttempts: 0, lockedUntil: new Date(now() + LOCKOUT_MS) }
            : { failedLoginAttempts: attempts }
        );
        throw new UnauthorizedError('That email or password does not match. Try again.', 'INVALID_CREDENTIALS');
      }

      const updated = await store.updateAdmin(admin.id, {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(now()),
        ...(needsRehash(admin.passwordHash) ? { passwordHash: await hashPassword(password) } : {}),
      });
      return issueSession(updated, meta);
    },

    /** Returns the formatted admin for a valid session token, or null. */
    async authenticate(token) {
      const session = await sessions.resolve('admin', token);
      if (!session || session.accessExpired) return null;
      const admin = await store.findAdminById(session.subjectId);
      return admin && admin.status === 'active' ? formatAdmin(admin) : null;
    },

    logout: token => sessions.revoke(token),

    /**
     * Changes the admin's name, sign-in email and/or password after confirming the current password.
     * A password change signs out every other session of this admin.
     */
    async updateCredentials(adminId, { name, email, currentPassword, newPassword, confirmPassword }, currentToken) {
      const admin = await store.findAdminById(adminId);
      if (!admin) throw new UnauthorizedError('Sign in to the Studio Panel to continue.', 'ADMIN_AUTH_REQUIRED');

      const nextEmail = email === undefined ? admin.email : normalizeEmail(email);
      if (!EMAIL_PATTERN.test(nextEmail) || nextEmail.length > 254) {
        throw new ValidationError('Enter a valid admin email address.');
      }
      const nextName = name === undefined ? admin.name : String(name).trim();
      if (!nextName || nextName.length > 120) throw new ValidationError('Enter your name (up to 120 characters).');
      const password = newPassword ? String(newPassword) : '';
      if (password && password.length < ADMIN_PASSWORD_MIN_LENGTH) {
        throw new ValidationError(`Use at least ${ADMIN_PASSWORD_MIN_LENGTH} characters for the new password.`);
      }
      if (confirmPassword !== undefined && confirmPassword !== '' && confirmPassword !== password) {
        throw new ValidationError('The new passwords do not match.');
      }
      if (!(await verifyPassword(currentPassword, admin.passwordHash))) {
        throw new UnauthorizedError('The current password is incorrect.', 'INVALID_CURRENT_PASSWORD');
      }

      if (nextEmail !== admin.email) {
        const existing = await store.findAdminByEmail(nextEmail);
        if (existing && existing.id !== admin.id) {
          throw new ConflictError('Another admin already uses this email.', 'ADMIN_EMAIL_TAKEN');
        }
      }

      const patch = { name: nextName, email: nextEmail };
      if (password) {
        patch.passwordHash = await hashPassword(password);
        patch.passwordChangedAt = new Date(now());
      }
      const updated = await store.updateAdmin(admin.id, patch);
      if (password) await sessions.revokeAll('admin', admin.id, currentToken);
      return { admin: formatAdmin(updated), passwordChanged: Boolean(password) };
    },
  };
}
