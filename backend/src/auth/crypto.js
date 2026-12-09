import { createHash, randomBytes, randomInt, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import bcrypt from 'bcryptjs';

const scrypt = promisify(scryptCallback);
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };

const BCRYPT_ROUNDS = 12;

/**
 * Hashes a password with bcrypt (same technique as the reference backend).
 */
export async function hashPassword(password) {
  return bcrypt.hash(String(password), BCRYPT_ROUNDS);
}

/** True when a stored hash is from the old scrypt scheme and should be re-hashed with bcrypt. */
export const needsRehash = storedHash => typeof storedHash === 'string' && !storedHash.startsWith('$2');

/**
 * Verifies a password against a stored bcrypt hash. Accounts created before the bcrypt switch
 * still have `scrypt$<salt>$<key>` hashes; those are checked with scrypt in constant time.
 */
export async function verifyPassword(password, storedHash) {
  if (typeof storedHash !== 'string') return false;
  if (storedHash.startsWith('$2')) return bcrypt.compare(String(password ?? ''), storedHash);
  const [scheme, salt, key] = storedHash.split('$');
  if (scheme !== 'scrypt' || !salt || !key) return false;
  const expected = Buffer.from(key, 'base64url');
  const actual = await scrypt(String(password ?? ''), Buffer.from(salt, 'base64url'), expected.length, SCRYPT_PARAMS);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

let dummyHash;
/**
 * Runs a password check against a throwaway hash so unknown emails take as long as wrong passwords.
 */
export async function burnPasswordCheck(password) {
  dummyHash ??= await hashPassword('bhiyu-timing-placeholder');
  await verifyPassword(password, dummyHash);
}

export const sha256 = value => createHash('sha256').update(String(value)).digest('hex');

/** Opaque, unguessable session token (256 bits). Only its SHA-256 hash is stored. */
export const createSessionToken = () => randomBytes(32).toString('base64url');

/** Numeric one-time password, zero-padded to `digits` length. */
export const generateOtp = (digits = 4) => String(randomInt(0, 10 ** digits)).padStart(digits, '0');

export function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && timingSafeEqual(left, right);
}
