import { createHash, randomBytes, randomInt, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };
const KEY_LENGTH = 64;

/**
 * Hashes a password with scrypt and a random salt. Format: `scrypt$<salt>$<key>` (base64url).
 */
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scrypt(String(password), salt, KEY_LENGTH, SCRYPT_PARAMS);
  return `scrypt$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

/**
 * Verifies a password against a stored scrypt hash in constant time.
 */
export async function verifyPassword(password, storedHash) {
  if (typeof storedHash !== 'string') return false;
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
