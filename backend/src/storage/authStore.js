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
    findUserByMobile: async (countryCode, mobile) => withId(await UserModel.findOne({ countryCode, mobile }).lean()),
    findUserByGoogleId: async googleId => withId(await UserModel.findOne({ googleId }).lean()),
    createUser: payload => guardDuplicates(async () => withId((await UserModel.create(payload)).toObject())),
    updateUser: (id, patch) =>
      guardDuplicates(async () =>
        withId(await UserModel.findByIdAndUpdate(id, { $set: patch }, { new: true, runValidators: true }).lean())
      ),
    /** Adds the first profile only if the account has none yet (atomic). Returns null otherwise. */
    setFirstProfile: async (id, profile, patch = {}) =>
      withId(
        await UserModel.findOneAndUpdate(
          { _id: id, 'profiles.0': { $exists: false } },
          { $set: { ...patch, profiles: [profile] } },
          { new: true, runValidators: true }
        ).lean()
      ),

    createOtp: async payload => withId((await OtpModel.create(payload)).toObject()),
    findOtp: async requestId => withId(await OtpModel.findOne({ requestId }).lean()),
    updateOtp: async (requestId, patch) =>
      withId(await OtpModel.findOneAndUpdate({ requestId }, { $set: patch }, { new: true }).lean()),
    incrementOtpAttempts: async requestId =>
      withId(await OtpModel.findOneAndUpdate({ requestId }, { $inc: { attempts: 1 } }, { new: true }).lean()),
    /** Marks an OTP request as used exactly once. Returns false if it was already consumed. */
    consumeOtp: async requestId =>
      Boolean(
        await OtpModel.findOneAndUpdate({ requestId, consumedAt: null }, { $set: { consumedAt: new Date() } }).lean()
      ),
    countOtpsSince: (destination, since) => OtpModel.countDocuments({ destination, createdAt: { $gte: since } }),

    createSession: async payload => withId((await SessionModel.create(payload)).toObject()),
    findSessionByHash: async tokenHash => withId(await SessionModel.findOne({ tokenHash }).lean()),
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
    state.sessions = state.sessions.filter(item => new Date(item.expiresAt).getTime() > current);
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
  const userKeys = ['accountId', 'email', ['countryCode', 'mobile'], 'googleId'];

  function update(collection, keys, id, patch) {
    const index = collection.findIndex(item => item.id === id);
    if (index < 0) return null;
    const next = { ...collection[index], ...patch, updatedAt: stamp() };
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
    findUserByMobile: async (countryCode, mobile) =>
      copy(state.users.find(item => item.countryCode === countryCode && item.mobile === mobile)),
    findUserByGoogleId: async googleId => copy(state.users.find(item => item.googleId === googleId)),
    createUser: async payload => insert(state.users, userKeys, payload),
    updateUser: async (id, patch) => update(state.users, userKeys, id, patch),
    setFirstProfile: async (id, profile, patch = {}) => {
      const user = state.users.find(item => item.id === id);
      if (!user || (user.profiles || []).length > 0) return null;
      return update(state.users, userKeys, id, { ...patch, profiles: [structuredClone(profile)] });
    },

    createOtp: async payload => insert(state.otps, [], payload),
    findOtp: async requestId => copy(state.otps.find(item => item.requestId === requestId)),
    updateOtp: async (requestId, patch) => {
      const item = state.otps.find(entry => entry.requestId === requestId);
      return item ? update(state.otps, [], item.id, patch) : null;
    },
    incrementOtpAttempts: async requestId => {
      const item = state.otps.find(entry => entry.requestId === requestId);
      return item ? update(state.otps, [], item.id, { attempts: (item.attempts || 0) + 1 }) : null;
    },
    consumeOtp: async requestId => {
      const item = state.otps.find(entry => entry.requestId === requestId);
      if (!item || item.consumedAt) return false;
      update(state.otps, [], item.id, { consumedAt: stamp() });
      return true;
    },
    countOtpsSince: async (destination, since) =>
      state.otps.filter(item => item.destination === destination && new Date(item.createdAt) >= since).length,

    createSession: async payload => insert(state.sessions, [], payload),
    findSessionByHash: async tokenHash => copy(state.sessions.find(item => item.tokenHash === tokenHash)),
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
