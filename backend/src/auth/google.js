import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { cert, deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { ServiceUnavailableError, UnauthorizedError, ValidationError } from '../errors/AppError.js';

/**
 * Reads the Firebase service account, in this order:
 * 1. FIREBASE_SERVICE_ACCOUNT_JSON — the JSON itself, or the JSON in base64 (for hosting such as Vercel)
 * 2. FIREBASE_SERVICE_ACCOUNT_PATH — path to the JSON file (relative paths are from backend/)
 * 3. the single `*firebase-adminsdk*.json` file in backend/keys/
 * Returns null when none is found. The key never leaves the server and is never logged.
 */
export function loadFirebaseServiceAccount({ json, filePath, keysDir } = {}) {
  const parse = (text, source) => {
    try {
      const account = JSON.parse(text);
      if (account.type !== 'service_account' || !account.project_id || !account.private_key || !account.client_email) {
        throw new Error('not a service account');
      }
      return account;
    } catch (error) {
      throw new Error(`The Firebase service account from ${source} is not valid (${error.message}).`);
    }
  };

  const raw = String(json || '').trim();
  if (raw) {
    return parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'), 'FIREBASE_SERVICE_ACCOUNT_JSON');
  }
  if (filePath) return parse(readFileSync(filePath, 'utf8'), 'FIREBASE_SERVICE_ACCOUNT_PATH');
  if (keysDir) {
    let files = [];
    try {
      files = readdirSync(keysDir).filter(name => /firebase-adminsdk.*\.json$/i.test(name));
    } catch {
      return null;
    }
    if (files.length === 1) return parse(readFileSync(path.join(keysDir, files[0]), 'utf8'), `keys/${files[0]}`);
    if (files.length > 1) throw new Error('More than one Firebase service account in backend/keys; set FIREBASE_SERVICE_ACCOUNT_PATH.');
  }
  return null;
}

const APP_NAME = 'bhiyu-google-sign-in';

/**
 * Verifies Firebase ID tokens from "Continue with Google" with the Firebase Admin SDK (signature,
 * expiry, issuer and audience = this Firebase project). Only Google sign-ins are accepted.
 */
export function createFirebaseGoogleVerifier({ serviceAccount }) {
  const existing = getApps().find(app => app.name === APP_NAME);
  if (existing) void deleteApp(existing);
  const app = initializeApp({ credential: cert(serviceAccount), projectId: serviceAccount.project_id }, APP_NAME);
  const auth = getAuth(app);

  return {
    projectId: serviceAccount.project_id,

    async verify(idToken) {
      let decoded;
      try {
        decoded = await auth.verifyIdToken(String(idToken || ''));
      } catch (error) {
        if (error?.code === 'auth/id-token-expired') {
          throw new UnauthorizedError('Google sign-in expired. Try Continue with Google again.', 'GOOGLE_TOKEN_EXPIRED');
        }
        if (error?.code === 'app/network-error') {
          throw new ServiceUnavailableError('Could not reach Google to check the sign-in. Try again.', 'GOOGLE_UNAVAILABLE');
        }
        throw new UnauthorizedError('Google sign-in could not be verified. Try again.', 'GOOGLE_TOKEN_INVALID');
      }
      if (decoded.firebase?.sign_in_provider !== 'google.com') {
        throw new UnauthorizedError('Use Continue with Google to get this token.', 'GOOGLE_TOKEN_INVALID');
      }
      return {
        // Google's own account id ("sub"), stable even if the Firebase project changes.
        googleId: String(decoded.firebase.identities?.['google.com']?.[0] ?? decoded.uid),
        email: decoded.email ? String(decoded.email).toLowerCase() : null,
        emailVerified: decoded.email_verified === true,
        name: decoded.name || '',
        picture: decoded.picture || '',
      };
    },
  };
}

/** Checks the profile Google returned before it is used to sign in. */
export function assertUsableGoogleProfile(profile) {
  if (!profile?.googleId) throw new UnauthorizedError('Google sign-in could not be verified. Try again.', 'GOOGLE_TOKEN_INVALID');
  if (!profile.email || !profile.emailVerified) {
    throw new ValidationError('Your Google account needs a verified email address.', 'GOOGLE_EMAIL_REQUIRED');
  }
}
