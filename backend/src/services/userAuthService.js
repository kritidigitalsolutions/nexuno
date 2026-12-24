import { randomInt, randomUUID } from 'node:crypto';
import { createSessionToken, generateOtp, hashPassword, needsRehash, safeEqual, sha256, verifyPassword } from '../auth/crypto.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  TooManyRequestsError,
  UnauthorizedError,
  ValidationError,
} from '../errors/AppError.js';
import { COUNTRIES, PROFILE_AVATARS, PROFILE_TYPES } from '../models/AppUser.js';
import { assertUsableGoogleProfile } from '../auth/google.js';

export const OTP_LENGTH = 4;
const OTP_PURPOSES = ['signup', 'login'];
const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 30 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const VERIFICATION_TTL_MS = 10 * 60 * 1000;
const MAX_PASSWORD_ATTEMPTS = 5;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const COUNTRY_CODE_PATTERN = /^\+[1-9]\d{0,3}$/;
const COUNTRY_BY_CODE = { '+91': 'India', '+1': 'United States', '+44': 'United Kingdom' };

const toIso = value => (value ? new Date(value).toISOString() : null);

export function formatUser(user) {
  return {
    id: String(user.id),
    accountId: user.accountId,
    fullName: user.fullName || '',
    email: user.email || null,
    countryCode: user.countryCode || null,
    mobile: user.mobile || null,
    country: user.country || '',
    profile: {
      name: user.profileName || user.fullName || '',
      avatar: user.avatar || null,
      // Image for the chosen avatar; null for the built-in avatar-1 … avatar-6 (bundled in the app).
      avatarUrl: user.avatarUrl || null,
      type: user.profileType || 'Personal',
      dateOfBirth: user.dateOfBirth || null,
    },
    profileSetupRequired: !user.profileCompleted,
    // How this account can sign in: OTP + password and/or Continue with Google.
    hasPassword: Boolean(user.passwordHash),
    googleLinked: Boolean(user.googleId),
    createdAt: toIso(user.createdAt),
    lastLoginAt: toIso(user.lastLoginAt),
  };
}

const PROFILE_TYPE_ALIASES = {
  personal: 'Personal',
  adult: 'Personal',
  kids: 'Kids',
  kid: 'Kids',
  child: 'Kids',
  children: 'Kids',
  family: 'Family',
};

/** "Personal" / "Kids" / "Family" from the app's value, in any letter case; empty → Personal. */
function cleanProfileType(value) {
  const key = String(value ?? '').trim().toLowerCase();
  if (!key) return 'Personal';
  const type = PROFILE_TYPE_ALIASES[key];
  if (!type) throw new ValidationError(`Profile type must be ${PROFILE_TYPES.join(', ')}.`, 'PROFILE_TYPE_INVALID');
  return type;
}

function cleanName(value, label = 'full name') {
  const name = String(value || '').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 80) throw new ValidationError(`Enter your ${label} (2–80 characters).`);
  return name;
}

function cleanMobile(countryCode, mobile) {
  const code = String(countryCode || '+91').trim();
  if (!COUNTRY_CODE_PATTERN.test(code)) throw new ValidationError('Select a valid country code.');
  // Like the reference's formatIndianPhone: "+91 98765-43210", "919876543210" and "09876543210"
  // are all 9876543210.
  let digits = String(mobile || '').replace(/\D/g, '');
  const prefix = code.slice(1);
  if (code === '+91') {
    if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
    else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  } else if (String(mobile).trim().startsWith('+') && digits.startsWith(prefix)) {
    digits = digits.slice(prefix.length);
  }
  const valid = code === '+91' ? /^\d{10}$/.test(digits) : /^\d{6,14}$/.test(digits);
  if (!valid) {
    throw new ValidationError(code === '+91' ? 'Enter a valid 10-digit mobile number.' : 'Enter a valid mobile number.');
  }
  return { countryCode: code, mobile: digits };
}

function cleanEmail(email) {
  const address = String(email || '').trim().toLowerCase();
  if (!EMAIL_PATTERN.test(address) || address.length > 254) throw new ValidationError('Enter a valid email address.');
  return address;
}

/** Mobile number when given, otherwise email. */
function readIdentity({ countryCode, mobile, email }) {
  if (mobile) {
    const clean = cleanMobile(countryCode, mobile);
    return { ...clean, destination: `${clean.countryCode}${clean.mobile}`, display: `${clean.countryCode} ${clean.mobile}` };
  }
  if (email) {
    const address = cleanEmail(email);
    return { email: address, destination: address, display: address };
  }
  throw new ValidationError('Enter your mobile number or email address.');
}

/** "Use at least 8 characters with a mix of letters, numbers and symbols." */
function cleanPassword(password, confirmPassword) {
  const value = String(password || '');
  // bcrypt reads at most 72 bytes, so longer passwords are refused rather than cut short.
  if (value.length < 8 || Buffer.byteLength(value) > 72 || !/[A-Za-z]/.test(value) || !/\d/.test(value) || !/[^A-Za-z0-9]/.test(value)) {
    throw new ValidationError('Use at least 8 characters with a mix of letters, numbers and symbols.', 'WEAK_PASSWORD');
  }
  if (confirmPassword !== undefined && confirmPassword !== value) {
    throw new ValidationError('Passwords do not match.', 'PASSWORD_MISMATCH');
  }
  return value;
}

function cleanDateOfBirth(value, now) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  const date = match ? new Date(Date.UTC(+match[1], +match[2] - 1, +match[3])) : null;
  if (!date || date.getUTCDate() !== +match[3] || date.getTime() > now || +match[1] < 1900) {
    throw new ValidationError('Enter a valid date of birth (YYYY-MM-DD).');
  }
  return match[0];
}

/**
 * App user authentication, following the app screens:
 *
 * Sign Up: Send OTP → Verify OTP → Create Password → Set up your profile
 * Login:   Send OTP → Verify OTP → Enter Password (or Forgot Password → new password)
 */
export function createUserAuthService({
  store,
  sessions,
  accessTtlMs,
  refreshTtlMs,
  otpSender = null,
  exposeDevOtp = false,
  activity = { recordLogin() {}, touch() {} },
  googleVerifier = null,
  // Studio Panel avatars: resolveForProfile(id, baseUrl) → { id, imageUrl } | null.
  avatars = null,
  logger = console,
  now = () => Date.now(),
}) {
  /**
   * Profile avatar: an avatar id from GET /avatars (Published in the Studio Panel), or one of the
   * built-in ids avatar-1 … avatar-6. The image link is stored with the profile.
   */
  async function resolveAvatar(avatar, baseUrl) {
    const value = String(avatar ?? '').trim();
    if (PROFILE_AVATARS.includes(value)) return { avatar: value, avatarUrl: '' };
    const found = value && avatars ? await avatars.resolveForProfile(value, baseUrl) : null;
    if (!found) throw new ValidationError('Choose an avatar from the list.', 'AVATAR_NOT_FOUND');
    return { avatar: found.id, avatarUrl: found.imageUrl };
  }

  const findByIdentity = identity =>
    identity.mobile ? store.findUserByMobile(identity.countryCode, identity.mobile) : store.findUserByEmail(identity.email);

  function assertActive(user) {
    if (user.status !== 'active') {
      throw new ForbiddenError('This account is suspended. Contact support for help.', 'ACCOUNT_SUSPENDED');
    }
  }

  async function newAccountId() {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const accountId = `BHY-${randomInt(100000, 1000000)}`;
      if (!(await store.findUserByAccountId(accountId))) return accountId;
    }
    throw new ServiceUnavailableError('Could not create the account right now. Try again.', 'ACCOUNT_ID_UNAVAILABLE');
  }

  /** Name for a new Google account: the Google name, else the part of the email before @. */
  function googleName(profile) {
    const name = String(profile.name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    if (name.length >= 2) return name;
    const local = profile.email.split('@')[0].replace(/[._-]+/g, ' ').trim().slice(0, 80);
    return local.length >= 2 ? local : 'Nexuno viewer';
  }

  async function startSession(user, meta, event) {
    const session = await sessions.issue('user', user.id, accessTtlMs, meta, { refreshTtlMs });
    activity.recordLogin(user, event, meta);
    const formatted = formatUser(user);
    return { ...session, profileSetupRequired: formatted.profileSetupRequired, user: formatted };
  }

  /** Finds the verified OTP behind a verification token, for the expected purpose. */
  async function readVerification(verificationToken, purpose) {
    const otp = verificationToken ? await store.findOtpByVerificationHash(sha256(verificationToken)) : null;
    if (!otp || otp.purpose !== purpose || new Date(otp.verificationExpiresAt).getTime() <= now()) {
      throw new UnauthorizedError('Your verification has expired. Request a new OTP.', 'VERIFICATION_EXPIRED');
    }
    return otp;
  }

  async function finishVerification(otp) {
    if (!(await store.consumeOtp(otp.requestId))) {
      throw new UnauthorizedError('Your verification has expired. Request a new OTP.', 'VERIFICATION_EXPIRED');
    }
  }

  /** Applies email / mobile changes, keeping at least one way to sign in. */
  async function contactPatch(user, { email, countryCode, mobile }) {
    const patch = {};
    const unset = [];
    if (email !== undefined) {
      if (email === '') unset.push('email');
      else {
        patch.email = cleanEmail(email);
        const owner = await store.findUserByEmail(patch.email);
        if (owner && owner.id !== user.id) throw new ConflictError('This email address is already in use.', 'EMAIL_TAKEN');
      }
    }
    if (mobile !== undefined) {
      if (mobile === '') unset.push('mobile', 'countryCode');
      else {
        Object.assign(patch, cleanMobile(countryCode ?? user.countryCode, mobile));
        const owner = await store.findUserByMobile(patch.countryCode, patch.mobile);
        if (owner && owner.id !== user.id) throw new ConflictError('This mobile number is already in use.', 'MOBILE_TAKEN');
      }
    }
    const hasEmail = unset.includes('email') ? false : Boolean(patch.email || user.email);
    const hasMobile = unset.includes('mobile') ? false : Boolean(patch.mobile || user.mobile);
    if (!hasEmail && !hasMobile) throw new ValidationError('Keep a mobile number or email address on your account.');
    return { patch, unset };
  }

  return {
    /**
     * Sign Up → "Send Sign Up OTP" / Login → "Send Login OTP". Calling it again resends a new code.
     */
    async sendOtp({ purpose, fullName, countryCode, mobile, email }) {
      const identity = readIdentity({ countryCode, mobile, email });
      const channel = identity.mobile ? 'mobile' : 'email';
      if (!otpSender || (otpSender.supports && !otpSender.supports(channel))) {
        throw new ServiceUnavailableError(
          channel === 'mobile'
            ? 'Mobile OTP is not available right now. Continue with email instead.'
            : 'Email OTP is not available right now. Continue with mobile instead.',
          'OTP_DELIVERY_NOT_CONFIGURED'
        );
      }
      const name = purpose === 'signup' ? cleanName(fullName) : '';
      const existing = await findByIdentity(identity);

      if (purpose === 'signup' && existing) {
        throw new ConflictError('This account is already registered. Log in instead.', 'ACCOUNT_EXISTS');
      }
      if (purpose === 'login') {
        if (!existing) throw new NotFoundError('No account found. Create an account to continue.', 'ACCOUNT_NOT_FOUND');
        assertActive(existing);
      }

      const previous = await store.findLatestOtp(identity.destination, purpose);
      const waitMs = previous ? new Date(previous.lastSentAt).getTime() + RESEND_COOLDOWN_MS - now() : 0;
      if (waitMs > 0) {
        const retryAfterSeconds = Math.ceil(waitMs / 1000);
        throw new TooManyRequestsError(`Wait ${retryAfterSeconds} seconds before requesting a new code.`, 'OTP_RESEND_TOO_SOON', {
          retryAfterSeconds,
        });
      }
      if (previous) await store.consumeOtp(previous.requestId);

      const otp = generateOtp(OTP_LENGTH);
      const requestId = randomUUID();
      await store.createOtp({
        requestId,
        purpose,
        destination: identity.destination,
        countryCode: identity.countryCode,
        mobile: identity.mobile,
        email: identity.email,
        fullName: name,
        otpHash: sha256(`${requestId}:${otp}`),
        expiresAt: new Date(now() + OTP_TTL_MS),
        attempts: 0,
        lastSentAt: new Date(now()),
        verifiedAt: null,
        verificationTokenHash: null,
        verificationExpiresAt: null,
        passwordAttempts: 0,
        consumedAt: null,
      });
      try {
        await otpSender.send({ channel, destination: identity.destination, purpose, otp });
      } catch (error) {
        // The code never arrived: retire it so the user can resend straight away.
        await store.consumeOtp(requestId);
        logger.error?.(`OTP delivery by ${channel} failed: ${error.message}`);
        throw new ServiceUnavailableError(
          channel === 'email'
            ? 'We could not send the code to this email. Check the address and try again.'
            : 'We could not send the code to this number. Try again.',
          'OTP_DELIVERY_FAILED'
        );
      }

      return {
        destination: identity.display,
        otpLength: OTP_LENGTH,
        expiresInSeconds: OTP_TTL_MS / 1000,
        resendAfterSeconds: RESEND_COOLDOWN_MS / 1000,
        ...(exposeDevOtp ? { devOtp: otp } : {}),
      };
    },

    /**
     * "Verify & Continue". Returns a verificationToken for the next step
     * (Create Password for signup, Enter Password for login).
     */
    async verifyOtp({ purpose, countryCode, mobile, email, otp }) {
      const identity = readIdentity({ countryCode, mobile, email });
      // Like the reference backend, the code is found by mobile/email alone: the newest code sent
      // to it, whatever `purpose` the app sends here. `purpose` in the answer says which it was.
      const active = await Promise.all(OTP_PURPOSES.map(item => store.findLatestOtp(identity.destination, item)));
      const record = active
        .filter(Boolean)
        .sort((a, b) => new Date(b.lastSentAt).getTime() - new Date(a.lastSentAt).getTime())[0];
      if (!record) {
        throw new NotFoundError('No active code. Tap Resend Code to get a new one.', 'OTP_NOT_FOUND');
      }
      if (new Date(record.expiresAt).getTime() <= now()) {
        throw new ValidationError('This code has expired. Tap Resend Code to get a new one.', 'OTP_EXPIRED');
      }
      if ((record.attempts || 0) >= MAX_OTP_ATTEMPTS) {
        throw new TooManyRequestsError('Too many incorrect codes. Tap Resend Code to get a new one.', 'OTP_TOO_MANY_ATTEMPTS');
      }
      const code = String(otp || '').trim();
      if (!safeEqual(sha256(`${record.requestId}:${code}`), record.otpHash)) {
        const attempts = (record.attempts || 0) + 1;
        await store.updateOtp(record.requestId, { attempts });
        throw new ValidationError('That code is not correct. Check it and try again.', 'OTP_INVALID', {
          attemptsRemaining: Math.max(0, MAX_OTP_ATTEMPTS - attempts),
        });
      }

      // Verifying the same code again (double tap, retry after a timeout) gives a new token.
      const verificationToken = createSessionToken();
      await store.updateOtp(record.requestId, {
        verifiedAt: new Date(now()),
        verificationTokenHash: sha256(verificationToken),
        verificationExpiresAt: new Date(now() + VERIFICATION_TTL_MS),
      });
      return {
        verificationToken,
        expiresInSeconds: VERIFICATION_TTL_MS / 1000,
        purpose: record.purpose,
        isNewUser: record.purpose === 'signup',
      };
    },

    /**
     * Sign Up → "Create Password" → Continue. Creates the account and signs in.
     */
    async register({ verificationToken, password, confirmPassword }, meta = {}) {
      const otp = await readVerification(verificationToken, 'signup');
      const cleanPasswordValue = cleanPassword(password, confirmPassword);
      const identity = { countryCode: otp.countryCode, mobile: otp.mobile, email: otp.email };
      if (await findByIdentity(identity)) {
        throw new ConflictError('This account is already registered. Log in instead.', 'ACCOUNT_EXISTS');
      }
      await finishVerification(otp);

      const user = await store.createUser({
        accountId: await newAccountId(),
        fullName: otp.fullName,
        ...(otp.mobile
          ? { countryCode: otp.countryCode, mobile: otp.mobile, country: COUNTRY_BY_CODE[otp.countryCode] || '' }
          : { email: otp.email, country: '' }),
        passwordHash: await hashPassword(cleanPasswordValue),
        profileName: '',
        avatar: '',
        profileType: 'Personal',
        dateOfBirth: '',
        profileCompleted: false,
        status: 'active',
        lastLoginAt: new Date(now()),
        passwordChangedAt: null,
      });
      return startSession(user, meta, 'signup');
    },

    /**
     * Login → "Enter Password" → Sign In.
     */
    async login({ verificationToken, password }, meta = {}) {
      const otp = await readVerification(verificationToken, 'login');
      const user = await findByIdentity({ countryCode: otp.countryCode, mobile: otp.mobile, email: otp.email });
      if (!user) throw new NotFoundError('No account found. Create an account to continue.', 'ACCOUNT_NOT_FOUND');
      assertActive(user);
      if (!user.passwordHash) {
        throw new UnauthorizedError(
          'This account uses Google sign-in. Continue with Google, or tap Forgot Password to set a password.',
          'PASSWORD_NOT_SET'
        );
      }

      if (!(await verifyPassword(password, user.passwordHash))) {
        const attempts = (otp.passwordAttempts || 0) + 1;
        if (attempts >= MAX_PASSWORD_ATTEMPTS) {
          await store.consumeOtp(otp.requestId);
          throw new TooManyRequestsError('Too many incorrect passwords. Request a new OTP to try again.', 'TOO_MANY_PASSWORD_ATTEMPTS');
        }
        await store.updateOtp(otp.requestId, { passwordAttempts: attempts });
        throw new UnauthorizedError('Incorrect password. Try again or tap Forgot Password.', 'INVALID_PASSWORD', {
          attemptsRemaining: MAX_PASSWORD_ATTEMPTS - attempts,
        });
      }

      await finishVerification(otp);
      const updated = await store.updateUser(user.id, {
        lastLoginAt: new Date(now()),
        // Accounts from before the bcrypt switch move to bcrypt on their next login.
        ...(needsRehash(user.passwordHash) ? { passwordHash: await hashPassword(password) } : {}),
      });
      return startSession(updated, meta, 'login');
    },

    /**
     * Login → Enter Password → "Forgot Password?". The login OTP already proved the user owns the
     * mobile/email, so the same verificationToken sets a new password, signs out other devices
     * and signs in.
     */
    async resetPassword({ verificationToken, password, confirmPassword }, meta = {}) {
      const otp = await readVerification(verificationToken, 'login');
      const cleanPasswordValue = cleanPassword(password, confirmPassword);
      const user = await findByIdentity({ countryCode: otp.countryCode, mobile: otp.mobile, email: otp.email });
      if (!user) throw new NotFoundError('No account found. Create an account to continue.', 'ACCOUNT_NOT_FOUND');
      assertActive(user);
      await finishVerification(otp);

      const updated = await store.updateUser(user.id, {
        passwordHash: await hashPassword(cleanPasswordValue),
        passwordChangedAt: new Date(now()),
        lastLoginAt: new Date(now()),
      });
      await sessions.revokeAll('user', user.id);
      return startSession(updated, meta, 'password_reset');
    },

    /**
     * Resolves an access token: `{ user }` when valid, `{ expired: true }` when the access token
     * has expired (the app should call refresh-token), or null.
     */
    async authenticate(token) {
      const session = await sessions.resolve('user', token);
      if (!session) return null;
      if (session.accessExpired) return { expired: true };
      const user = await store.findUserById(session.subjectId);
      if (!user) return null;
      if (user.status !== 'active') return { blocked: true };
      activity.touch(user.id);
      return { user: formatUser(user) };
    },

    /**
     * Refresh Token — exchanges a refresh token for a new access token and a new refresh token.
     * The old refresh token stops working.
     */
    async refreshToken(refreshToken) {
      if (!refreshToken) {
        throw new UnauthorizedError('No refresh token was sent. Log in again.', 'REFRESH_TOKEN_REQUIRED');
      }
      const tokens = await sessions.refresh('user', refreshToken, accessTtlMs, refreshTtlMs);
      if (!tokens) {
        throw new UnauthorizedError('Your session has ended. Log in again.', 'REFRESH_TOKEN_INVALID');
      }
      const { subjectId, ...rest } = tokens;
      const user = await store.findUserById(subjectId);
      if (!user || user.status !== 'active') {
        await sessions.revoke(rest.token);
        throw new UnauthorizedError('Your session has ended. Log in again.', 'REFRESH_TOKEN_INVALID');
      }
      return rest;
    },

    /**
     * "Set up your profile" → Continue.
     */
    async setupProfile(userId, { avatar, fullName, profileType: rawProfileType }, { baseUrl = '' } = {}) {
      const profileType = cleanProfileType(rawProfileType);
      const chosen = await resolveAvatar(avatar, baseUrl);
      const name = cleanName(fullName);
      const user = await store.findUserById(userId);
      return formatUser(
        await store.updateUser(user.id, {
          ...chosen,
          profileName: name,
          profileType,
          profileCompleted: true,
          ...(user.fullName ? {} : { fullName: name }),
        })
      );
    },

    async getProfile(userId) {
      return formatUser(await store.findUserById(userId));
    },

    /**
     * Edit Profile — one API for both the "Edit Profile" and the account "Update Information"
     * screens. Send only the fields that changed.
     */
    async editProfile(userId, { fullName, profileName, avatar, email, countryCode, mobile, country, dateOfBirth }, { baseUrl = '' } = {}) {
      const user = await store.findUserById(userId);
      const { patch, unset } = await contactPatch(user, { email, countryCode, mobile });
      if (fullName !== undefined) patch.fullName = cleanName(fullName);
      if (profileName !== undefined) patch.profileName = cleanName(profileName, 'profile name');
      if (country !== undefined) {
        if (!COUNTRIES.includes(country)) throw new ValidationError(`Country must be one of: ${COUNTRIES.join(', ')}.`);
        patch.country = country;
      }
      if (avatar !== undefined) Object.assign(patch, await resolveAvatar(avatar, baseUrl));
      if (dateOfBirth !== undefined) {
        if (dateOfBirth === '') patch.dateOfBirth = '';
        else patch.dateOfBirth = cleanDateOfBirth(dateOfBirth, now());
      }
      return formatUser(await store.updateUser(user.id, patch, unset));
    },

    /**
     * Welcome → "Continue with Google" (sign in and sign up in one call). The app signs in with
     * Google through Firebase Auth and sends the Firebase ID token. A new Google account gets a
     * Nexuno account (then "Set up your profile"); an existing account with the same verified email
     * is linked to Google.
     */
    async googleSignIn({ idToken }, meta = {}) {
      if (!googleVerifier) {
        throw new ServiceUnavailableError('Google sign-in is not configured on this server.', 'GOOGLE_SIGN_IN_NOT_CONFIGURED');
      }
      const profile = await googleVerifier.verify(idToken);
      assertUsableGoogleProfile(profile);

      let user = await store.findUserByGoogleId(profile.googleId);
      let isNewUser = false;
      if (!user) {
        const byEmail = await store.findUserByEmail(profile.email);
        if (byEmail) {
          assertActive(byEmail);
          if (byEmail.googleId && byEmail.googleId !== profile.googleId) {
            throw new ConflictError('This email is linked to a different Google account.', 'GOOGLE_ACCOUNT_MISMATCH');
          }
          // Google has verified this email, so the account is linked to the Google account.
          user = await store.updateUser(byEmail.id, { googleId: profile.googleId });
        } else {
          isNewUser = true;
          user = await store.createUser({
            accountId: await newAccountId(),
            fullName: googleName(profile),
            email: profile.email,
            country: '',
            passwordHash: null,
            googleId: profile.googleId,
            profileName: '',
            avatar: '',
            profileType: 'Personal',
            dateOfBirth: '',
            profileCompleted: false,
            status: 'active',
            lastLoginAt: new Date(now()),
            passwordChangedAt: null,
          });
        }
      }
      assertActive(user);
      if (!isNewUser) user = await store.updateUser(user.id, { lastLoginAt: new Date(now()) });
      const session = await startSession(user, { ...meta, authProvider: 'google' }, isNewUser ? 'signup' : 'login');
      return { ...session, isNewUser };
    },

    /** Ends the session of a Bearer token, which may be the access token or the refresh token. */
    async logout(bearerToken) {
      if (!bearerToken) return;
      await sessions.revoke(bearerToken);
      await sessions.revokeByRefreshToken(bearerToken);
    },

    /**
     * Privacy & Security → Change Password. Signs out every other device; the caller's session
     * stays signed in.
     */
    async changePassword(userId, currentToken, { currentPassword, newPassword, confirmPassword }) {
      const user = await store.findUserById(userId);
      if (!user.passwordHash) {
        throw new ValidationError('This account has no password yet. Use Forgot Password to set one.', 'PASSWORD_NOT_SET');
      }
      if (!(await verifyPassword(currentPassword, user.passwordHash))) {
        throw new UnauthorizedError('Your current password is incorrect.', 'INVALID_CURRENT_PASSWORD');
      }
      const value = cleanPassword(newPassword, confirmPassword);
      if (await verifyPassword(value, user.passwordHash)) {
        throw new ValidationError('Choose a new password that is different from your current one.', 'PASSWORD_UNCHANGED');
      }
      await store.updateUser(user.id, { passwordHash: await hashPassword(value), passwordChangedAt: new Date(now()) });
      await sessions.revokeAll('user', user.id, currentToken);
    },

    /** Privacy & Security → Delete Account. Ends every session and deletes the account. */
    async deleteAccount(userId) {
      await sessions.revokeAll('user', userId);
      await store.deleteUser(userId);
    },
  };
}
