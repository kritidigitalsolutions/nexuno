import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { ConflictError } from '../errors/AppError.js';
import { AdminUser } from '../models/AdminUser.js';
import { AppUser } from '../models/AppUser.js';
import { AuthSession } from '../models/AuthSession.js';
import { OtpRequest } from '../models/OtpRequest.js';

/*
 * Auth persistence used by the admin and app-user auth services. Two implementations share one
 * interface: MongoDB (production) and an in-memory store that can persist to a JSON file for local
 * development when MongoDB is not running (and for tests).
 */

function duplicateError() {
  return new ConflictError('An account with these details already exists.', 'ACCOUNT_EXISTS');
}

function withId(doc) {
  if (!doc) return null;
  const { _id, __v, ...rest } = doc;
  return { id: String(_id), ...rest };
}

async function guardDuplicates(work) {
  try {
    return await work();
  } catch (error) {
    if (error?.code === 11000) throw duplicateError();
    throw error;
  }
}

/**
 * MongoDB-backed auth store (Mongoose models).
 */
export function createMongoAuthStore({
  AdminModel = AdminUser,
  UserModel = AppUser,
  OtpModel = OtpRequest,
  SessionModel = AuthSession,
} = {}) {
  return {
    countAdmins: () => AdminModel.countDocuments({}),
    findAdminByEmail: async email => withId(await AdminModel.findOne({ email }).lean()),
    findAdminById: async id => withId(await AdminModel.findById(id).lean()),
    createAdmin: payload => guardDuplicates(async () => withId((await AdminModel.create(payload)).toObject())),
    updateAdmin: (id, patch) =>
      guardDuplicates(async () =>
        withId(await AdminModel.findByIdAndUpdate(id, { $set: patch }, { new: true, runValidators: true }).lean())
      ),

    findUserById: async id => withId(await UserModel.findById(id).lean()),
    findUserByAccountId: async accountId => withId(await UserModel.findOne({ accountId }).lean()),
    findUserByEmail: async email => withId(await UserModel.findOne({ email }).lean()),
    findUserByGoogleId: async googleId => withId(await UserModel.findOne({ googleId }).lean()),
    findUserByMobile: async (countryCode, mobile) => withId(await UserModel.findOne({ countryCode, mobile }).lean()),
    createUser: payload => guardDuplicates(async () => withId((await UserModel.create(payload)).toObject())),
    deleteUser: async id => {
      await UserModel.deleteOne({ _id: id });
    },
    updateUser: (id, patch, unset = []) =>
      guardDuplicates(async () =>
        withId(
          await UserModel.findByIdAndUpdate(
            id,
            { $set: patch, ...(unset.length ? { $unset: Object.fromEntries(unset.map(key => [key, 1])) } : {}) },
            { new: true, runValidators: true }
          ).lean()
        )
      ),
    /**
     * Counts a parental PIN try before the PIN is compared, so parallel requests cannot get extra
     * tries. A lock that has ended starts a new count. Null = none left.
     */
    takePinAttempt: async (id, max, at) =>
      withId(
        (await UserModel.findOneAndUpdate(
          { _id: id, parentalPinLockedUntil: { $lte: at } },
          { $set: { parentalPinAttempts: 1, parentalPinLockedUntil: null } },
          { new: true }
        ).lean()) ??
          (await UserModel.findOneAndUpdate(
            { _id: id, parentalPinAttempts: { $lt: max } },
            { $inc: { parentalPinAttempts: 1 } },
            { new: true }
          ).lean())
      ),

    createOtp: async payload => withId((await OtpModel.create(payload)).toObject()),
    /** Newest unused OTP for this mobile/email and purpose. */
    findLatestOtp: async (destination, purpose) =>
      withId(await OtpModel.findOne({ destination, purpose, consumedAt: null }).sort({ createdAt: -1 }).lean()),
    findOtpByVerificationHash: async verificationTokenHash =>
      withId(await OtpModel.findOne({ verificationTokenHash, consumedAt: null }).lean()),
    updateOtp: async (requestId, patch) =>
      withId(await OtpModel.findOneAndUpdate({ requestId }, { $set: patch }, { new: true }).lean()),
    /** Counts a try before the code is compared, so parallel requests cannot get extra tries. Null = none left. */
    takeOtpAttempt: async (requestId, max) =>
      withId(
        await OtpModel.findOneAndUpdate({ requestId, attempts: { $lt: max } }, { $inc: { attempts: 1 } }, { new: true }).lean()
      ),
    /**
     * Uses an OTP exactly once: the record is deleted, as the reference backend deletes its OTP
     * after a successful verify. Returns false if it was already used.
     */
    consumeOtp: async requestId => (await OtpModel.deleteOne({ requestId, consumedAt: null })).deletedCount === 1,

    createSession: async payload => withId((await SessionModel.create(payload)).toObject()),
    findSessionByHash: async tokenHash => withId(await SessionModel.findOne({ tokenHash }).lean()),
    findSessionByRefreshHash: async refreshTokenHash => withId(await SessionModel.findOne({ refreshTokenHash }).lean()),
    /** Replaces the tokens of the session that owns `refreshTokenHash`, atomically. */
    rotateSession: async (refreshTokenHash, patch) =>
      withId(await SessionModel.findOneAndUpdate({ refreshTokenHash }, { $set: patch }, { new: true }).lean()),
    updateSession: async (tokenHash, patch) =>
      withId(await SessionModel.findOneAndUpdate({ tokenHash }, { $set: patch }, { new: true }).lean()),
    deleteSessionByHash: tokenHash => SessionModel.deleteOne({ tokenHash }),
    deleteSessionsForSubject: (subjectType, subjectId, keepHash) =>
      SessionModel.deleteMany({
        subjectType,
        subjectId,
        ...(keepHash ? { tokenHash: { $ne: keepHash } } : {}),
      }),
  };
}

const emptyState = () => ({ admins: [], users: [], otps: [], sessions: [] });

/**
 * In-memory auth store. With `filePath`, state is persisted as JSON so local development keeps
 * accounts across restarts without MongoDB. Dates round-trip as ISO strings.
 */
export function createMemoryAuthStore({ filePath, now = () => Date.now() } = {}) {
  const resolvedPath = filePath ? path.resolve(filePath) : null;
  let state = emptyState();

  if (resolvedPath && existsSync(resolvedPath)) {
    try {
      const parsed = JSON.parse(readFileSync(resolvedPath, 'utf8'));
      state = { ...emptyState(), ...parsed };
    } catch {
      state = emptyState();
    }
  }

  function persist() {
    if (!resolvedPath) return;
    // Drop expired OTPs and sessions so the file does not grow forever.
    const current = now();
    state.otps = state.otps.filter(item => new Date(item.expiresAt).getTime() + 3600_000 > current);
    state.sessions = state.sessions.filter(item => new Date(item.purgeAt ?? item.expiresAt).getTime() > current);
    mkdirSync(path.dirname(resolvedPath), { recursive: true });
    writeFileSync(resolvedPath, JSON.stringify(state, null, 2), 'utf8');
  }

  const copy = value => (value ? structuredClone(value) : null);
  const stamp = () => new Date(now()).toISOString();

  function assertUnique(collection, record, keys) {
    const taken = collection.some(
      item =>
        item.id !== record.id &&
        keys.some(key => {
          const fields = Array.isArray(key) ? key : [key];
          return fields.every(field => typeof record[field] === 'string' && item[field] === record[field]);
        })
    );
    if (taken) throw duplicateError();
  }

  const adminKeys = ['email'];
  const userKeys = ['accountId', 'email', 'googleId', ['countryCode', 'mobile']];

  function update(collection, keys, id, patch, unset = []) {
    const index = collection.findIndex(item => item.id === id);
    if (index < 0) return null;
    const next = { ...collection[index], ...patch, updatedAt: stamp() };
    for (const key of unset) delete next[key];
    assertUnique(collection, next, keys);
    collection[index] = next;
    persist();
    return copy(next);
  }

  function insert(collection, keys, payload) {
    const record = { id: randomUUID(), ...structuredClone(payload), createdAt: stamp(), updatedAt: stamp() };
    assertUnique(collection, record, keys);
    collection.push(record);
    persist();
    return copy(record);
  }

  const findOtp = requestId => state.otps.find(item => item.requestId === requestId);

  return {
    filePath: resolvedPath,

    countAdmins: async () => state.admins.length,
    findAdminByEmail: async email => copy(state.admins.find(item => item.email === email)),
    findAdminById: async id => copy(state.admins.find(item => item.id === id)),
    createAdmin: async payload => insert(state.admins, adminKeys, payload),
    updateAdmin: async (id, patch) => update(state.admins, adminKeys, id, patch),

    findUserById: async id => copy(state.users.find(item => item.id === id)),
    findUserByAccountId: async accountId => copy(state.users.find(item => item.accountId === accountId)),
    findUserByEmail: async email => copy(state.users.find(item => item.email === email)),
    findUserByGoogleId: async googleId => copy(state.users.find(item => item.googleId === googleId)),
    findUserByMobile: async (countryCode, mobile) =>
      copy(state.users.find(item => item.countryCode === countryCode && item.mobile === mobile)),
    createUser: async payload => insert(state.users, userKeys, payload),
    updateUser: async (id, patch, unset = []) => update(state.users, userKeys, id, patch, unset),
    takePinAttempt: async (id, max, at) => {
      const user = state.users.find(item => item.id === id);
      const { parentalPinAttempts: attempts = 0, parentalPinLockedUntil: lockedUntil } = user ?? {};
      if (lockedUntil && new Date(lockedUntil) <= at) {
        return update(state.users, userKeys, id, { parentalPinAttempts: 1, parentalPinLockedUntil: null });
      }
      return attempts < max ? update(state.users, userKeys, id, { parentalPinAttempts: attempts + 1 }) : null;
    },
    deleteUser: async id => {
      state.users = state.users.filter(item => item.id !== id);
      persist();
    },

    createOtp: async payload => insert(state.otps, [], payload),
    findLatestOtp: async (destination, purpose) => {
      const matches = state.otps.filter(
        item => item.destination === destination && item.purpose === purpose && !item.consumedAt
      );
      return copy(matches.at(-1));
    },
    findOtpByVerificationHash: async verificationTokenHash =>
      copy(state.otps.find(item => item.verificationTokenHash === verificationTokenHash && !item.consumedAt)),
    updateOtp: async (requestId, patch) => {
      const item = findOtp(requestId);
      return item ? update(state.otps, [], item.id, patch) : null;
    },
    takeOtpAttempt: async (requestId, max) => {
      const item = findOtp(requestId);
      return item && (item.attempts || 0) < max ? update(state.otps, [], item.id, { attempts: (item.attempts || 0) + 1 }) : null;
    },
    consumeOtp: async requestId => {
      const item = findOtp(requestId);
      if (!item || item.consumedAt) return false;
      state.otps = state.otps.filter(entry => entry !== item);
      persist();
      return true;
    },

    createSession: async payload => insert(state.sessions, [], payload),
    findSessionByHash: async tokenHash => copy(state.sessions.find(item => item.tokenHash === tokenHash)),
    findSessionByRefreshHash: async refreshTokenHash =>
      copy(state.sessions.find(item => item.refreshTokenHash === refreshTokenHash)),
    rotateSession: async (refreshTokenHash, patch) => {
      const item = state.sessions.find(entry => entry.refreshTokenHash === refreshTokenHash);
      return item ? update(state.sessions, [], item.id, patch) : null;
    },
    updateSession: async (tokenHash, patch) => {
      const item = state.sessions.find(entry => entry.tokenHash === tokenHash);
      return item ? update(state.sessions, [], item.id, patch) : null;
    },
    deleteSessionByHash: async tokenHash => {
      state.sessions = state.sessions.filter(item => item.tokenHash !== tokenHash);
      persist();
    },
    deleteSessionsForSubject: async (subjectType, subjectId, keepHash) => {
      state.sessions = state.sessions.filter(
        item => item.subjectType !== subjectType || item.subjectId !== subjectId || item.tokenHash === keepHash
      );
      persist();
    },
  };
}
