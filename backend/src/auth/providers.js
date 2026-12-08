import { UnauthorizedError } from '../errors/AppError.js';

/**
 * Development OTP sender: writes the code to the server log instead of sending SMS/email.
 * Never used in production — there, OTP endpoints return 503 until a real sender is wired in.
 */
export function createConsoleOtpSender(log = console) {
  return {
    async send({ channel, destination, otp, purpose }) {
      (log.info || log.log).call(log, `[dev OTP] ${purpose} code for ${channel} ${destination}: ${otp}`);
    },
  };
}

const GOOGLE_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);

/**
 * Verifies a Google Sign-In ID token through Google's tokeninfo endpoint and checks the audience
 * against the configured OAuth client IDs (web/Android/iOS). Returns null when no client ID is set.
 */
export function createGoogleTokenVerifier(clientIds, fetchImpl = globalThis.fetch) {
  const allowed = new Set((clientIds || []).filter(Boolean));
  if (allowed.size === 0) return null;

  return async function verifyGoogleIdToken(idToken) {
    let response;
    try {
      response = await fetchImpl(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
    } catch {
      throw new UnauthorizedError('Google sign-in could not be verified. Try again.', 'GOOGLE_TOKEN_INVALID');
    }
    const claims = response.ok ? await response.json().catch(() => null) : null;
    const valid =
      claims &&
      allowed.has(claims.aud) &&
      GOOGLE_ISSUERS.has(claims.iss) &&
      Number(claims.exp) * 1000 > Date.now() &&
      typeof claims.sub === 'string';
    if (!valid) {
      throw new UnauthorizedError('Google sign-in could not be verified. Try again.', 'GOOGLE_TOKEN_INVALID');
    }
    return {
      sub: claims.sub,
      email: claims.email ? String(claims.email).toLowerCase() : null,
      emailVerified: claims.email_verified === true || claims.email_verified === 'true',
      name: claims.name || '',
    };
  };
}
