import { randomInt, randomUUID } from 'node:crypto';
import { createSessionToken, generateOtp, safeEqual, sha256 } from '../auth/crypto.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  TooManyRequestsError,
  UnauthorizedError,
  ValidationError,
} from '../errors/AppError.js';
import { COUNTRIES } from '../models/AppUser.js';
import { assertUsableGoogleProfile } from '../auth/google.js';
import { accountProfiles, cleanName, cleanProfileType, resolveAvatar, sessionProfile } from './profileFields.js';

export const OTP_LENGTH = 4;
const OTP_PURPOSES = ['signup', 'login'];
const PIN_PURPOSE = 'parental_pin';
const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 30 * 1000;
const MAX_OTP_ATTEMPTS = 5;
// The OTP is the only sign-in check, so wrong tries also add up over resent codes.
const MAX_FAILED_ATTEMPTS = 10;
const FAILED_ATTEMPTS_WINDOW_MS = 60 * 60 * 1000;
const VERIFICATION_TTL_MS = 10 * 60 * 1000;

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
      type: accountProfiles(user)[0].type,
      dateOfBirth: user.dateOfBirth || null,
    },
    profileSetupRequired: !user.profileCompleted,
    // Sign in is by OTP, and by Continue with Google once it has been used.
    googleLinked: Boolean(user.googleId),
    createdAt: toIso(user.createdAt),
    lastLoginAt: toIso(user.lastLoginAt),
  };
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

/** A contact as shown on a screen a child can see: "+91 ******3210", "a***@gmail.com". */
const maskContact = ({ countryCode, mobile, email }) =>
  mobile ? `${countryCode} ******${mobile.slice(-4)}` : email.replace(/^(.).*(?=@)/, '$1***');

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
 * Sign Up: Send OTP → Verify OTP → register → Set up your profile
 * Login:   Send OTP → Verify OTP → login
 *
 * There are no passwords: the verified OTP (or Continue with Google) is the sign-in.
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

  /** Wrong tries for this mobile / email in the last hour, over every code sent to it. */
  function failedAttempts(otp) {
    const since = otp?.failingSince ? new Date(otp.failingSince).getTime() : null;
    if (!since || now() - since >= FAILED_ATTEMPTS_WINDOW_MS) return { count: 0, since: null };
    return { count: (otp.earlierAttempts || 0) + (otp.attempts || 0), since };
  }

  const canSend = (channel, identity) => Boolean(otpSender) && (!otpSender.supports || otpSender.supports(channel, identity.destination));

  /** Sends a new code, which replaces the last one for the same contact and purpose. */
  async function issueOtp({ purpose, channel, identity, fullName = '' }) {
    const previous = await store.findLatestOtp(identity.destination, purpose);
    const waitMs = previous ? new Date(previous.lastSentAt).getTime() + RESEND_COOLDOWN_MS - now() : 0;
    if (waitMs > 0) {
      const retryAfterSeconds = Math.ceil(waitMs / 1000);
      throw new TooManyRequestsError(`Wait ${retryAfterSeconds} seconds before requesting a new code.`, 'OTP_RESEND_TOO_SOON', {
        retryAfterSeconds,
      });
    }
    const failed = failedAttempts(previous);
    if (failed.count >= MAX_FAILED_ATTEMPTS) {
      const retryAfterSeconds = Math.ceil((failed.since + FAILED_ATTEMPTS_WINDOW_MS - now()) / 1000);
      throw new TooManyRequestsError('Too many incorrect codes. Try again later.', 'OTP_TOO_MANY_ATTEMPTS', { retryAfterSeconds });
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
      fullName,
      otpHash: sha256(`${requestId}:${otp}`),
      expiresAt: new Date(now() + OTP_TTL_MS),
      attempts: 0,
      earlierAttempts: failed.count,
      failingSince: failed.since ? new Date(failed.since) : null,
      lastSentAt: new Date(now()),
      verifiedAt: null,
      verificationTokenHash: null,
      verificationExpiresAt: null,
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
      otpLength: OTP_LENGTH,
      expiresInSeconds: OTP_TTL_MS / 1000,
      resendAfterSeconds: RESEND_COOLDOWN_MS / 1000,
      ...(exposeDevOtp ? { devOtp: otp } : {}),
    };
  }

  /** The newest code of several `[destination, purpose]` pairs. */
  async function newestOtp(pairs) {
    const active = await Promise.all(pairs.map(([destination, purpose]) => store.findLatestOtp(destination, purpose)));
    const record = active
      .filter(Boolean)
      .sort((a, b) => new Date(b.lastSentAt).getTime() - new Date(a.lastSentAt).getTime())[0];
    if (!record) throw new NotFoundError('No active code. Tap Resend Code to get a new one.', 'OTP_NOT_FOUND');
    return record;
  }

  /** Compares the code the user typed. Answers the tries used, or throws. */
  async function checkOtp(record, otp) {
    if (new Date(record.expiresAt).getTime() <= now()) {
      throw new ValidationError('This code has expired. Tap Resend Code to get a new one.', 'OTP_EXPIRED');
    }
    const tried = await store.takeOtpAttempt(record.requestId, MAX_OTP_ATTEMPTS);
    if (!tried) {
      throw new TooManyRequestsError('Too many incorrect codes. Tap Resend Code to get a new one.', 'OTP_TOO_MANY_ATTEMPTS');
    }
    const code = String(otp || '').trim();
    if (!safeEqual(sha256(`${record.requestId}:${code}`), record.otpHash)) {
      if (!record.failingSince) await store.updateOtp(record.requestId, { failingSince: new Date(now()) });
      throw new ValidationError('That code is not correct. Check it and try again.', 'OTP_INVALID', {
        attemptsRemaining: MAX_OTP_ATTEMPTS - tried.attempts,
      });
    }
    return tried.attempts;
  }

  /** The account's own mobile number and email, as OTP contacts. */
  const contactsOf = user => [
    ...(user.mobile ? [{ channel: 'mobile', identity: readIdentity({ countryCode: user.countryCode, mobile: user.mobile }) }] : []),
    ...(user.email ? [{ channel: 'email', identity: readIdentity({ email: user.email }) }] : []),
  ];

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
      if (!canSend(channel, identity)) {
        throw new ServiceUnavailableError(
          channel === 'mobile'
            ? 'Mobile OTP is not available for this number. Continue with email instead.'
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

      return { destination: identity.display, ...(await issueOtp({ purpose, channel, identity, fullName: name })) };
    },

    /**
     * "Verify & Continue". Returns a verificationToken, which the app sends straight on to register
     * (signup) or login.
     */
    async verifyOtp({ purpose, countryCode, mobile, email, otp }) {
      const identity = readIdentity({ countryCode, mobile, email });
      // Like the reference backend, the code is found by mobile/email alone: the newest code sent
      // to it, whatever `purpose` the app sends here. `purpose` in the answer says which it was.
      const record = await newestOtp(OTP_PURPOSES.map(item => [identity.destination, item]));
      const attempts = await checkOtp(record, otp);

      // Verifying the same code again (double tap, retry after a timeout) gives a new token.
      const verificationToken = createSessionToken();
      await store.updateOtp(record.requestId, {
        // A correct code does not use up a try.
        attempts: attempts - 1,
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
     * Forgot PIN: sends a code to the account's own mobile number or email (never to one the app
     * sends), so only the account owner can set a new parental PIN. Mobile first, unless `channel` says.
     */
    async sendPinOtp(userId, { channel } = {}) {
      const contacts = contactsOf(await store.findUserById(userId)).filter(item => canSend(item.channel, item.identity));
      if (!contacts.length) {
        throw new ServiceUnavailableError('We cannot send a code to this account right now. Contact support for help.', 'OTP_DELIVERY_NOT_CONFIGURED');
      }
      const contact = channel ? contacts.find(item => item.channel === channel) : contacts[0];
      if (!contact) {
        throw new ValidationError(
          channel === 'email' ? 'We cannot send a code by email to this account.' : 'We cannot send a code by SMS to this account.',
          'OTP_CHANNEL_UNAVAILABLE'
        );
      }
      const sent = await issueOtp({ purpose: PIN_PURPOSE, ...contact });
      return { channel: contact.channel, destination: maskContact(contact.identity), channels: contacts.map(item => item.channel), ...sent };
    },

    /** Checks the Forgot PIN code and uses it up. */
    async usePinOtp(userId, otp) {
      const contacts = contactsOf(await store.findUserById(userId));
      const record = await newestOtp(contacts.map(({ identity }) => [identity.destination, PIN_PURPOSE]));
      await checkOtp(record, otp);
      if (!(await store.consumeOtp(record.requestId))) {
        throw new NotFoundError('No active code. Tap Resend Code to get a new one.', 'OTP_NOT_FOUND');
      }
    },

    /**
     * Sign Up, straight after Verify OTP. Creates the account and signs in.
     */
    async register({ verificationToken }, meta = {}) {
      const otp = await readVerification(verificationToken, 'signup');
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
        profileName: '',
        avatar: '',
        profileType: 'Adult',
        dateOfBirth: '',
        profileCompleted: false,
        status: 'active',
        lastLoginAt: new Date(now()),
      });
      return startSession(user, meta, 'signup');
    },

    /** Login, straight after Verify OTP: the code proved who owns the mobile / email. */
    async login({ verificationToken }, meta = {}) {
      const otp = await readVerification(verificationToken, 'login');
      const user = await findByIdentity({ countryCode: otp.countryCode, mobile: otp.mobile, email: otp.email });
      if (!user) throw new NotFoundError('No account found. Create an account to continue.', 'ACCOUNT_NOT_FOUND');
      assertActive(user);
      await finishVerification(otp);
      return startSession(await store.updateUser(user.id, { lastLoginAt: new Date(now()) }), meta, 'login');
    },

    /**
     * Resolves an access token: `{ user, profile, profileSelected }` when valid (`profile` is the one
     * selected on this session, null when it was deleted), `{ expired: true }` when the access token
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
      return { user: formatUser(user), profile: sessionProfile(user, session.profileId), profileSelected: Boolean(session.profileId) };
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
      const chosen = await resolveAvatar(avatars, avatar, baseUrl);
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
     * screens. Send only the fields that changed. `beforeContactChange` runs when the email or mobile
     * number changes, and may refuse it.
     */
    async editProfile(userId, { fullName, profileName, avatar, email, countryCode, mobile, country, dateOfBirth }, { baseUrl = '', beforeContactChange } = {}) {
      const user = await store.findUserById(userId);
      const { patch, unset } = await contactPatch(user, { email, countryCode, mobile });
      const changes = key => (unset.includes(key) ? Boolean(user[key]) : patch[key] !== undefined && patch[key] !== user[key]);
      if (['email', 'mobile', 'countryCode'].some(changes)) await beforeContactChange?.();
      if (fullName !== undefined) patch.fullName = cleanName(fullName);
      if (profileName !== undefined) patch.profileName = cleanName(profileName, 'profile name');
      if (country !== undefined) {
        if (!COUNTRIES.includes(country)) throw new ValidationError(`Country must be one of: ${COUNTRIES.join(', ')}.`);
        patch.country = country;
      }
      if (avatar !== undefined) Object.assign(patch, await resolveAvatar(avatars, avatar, baseUrl));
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
            googleId: profile.googleId,
            profileName: '',
            avatar: '',
            profileType: 'Adult',
            dateOfBirth: '',
            profileCompleted: false,
            status: 'active',
            lastLoginAt: new Date(now()),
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

    /** Privacy & Security → Delete Account. Ends every session and deletes the account. */
    async deleteAccount(userId) {
      await sessions.revokeAll('user', userId);
      await store.deleteUser(userId);
    },
  };
}
