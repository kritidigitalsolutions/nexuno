import { randomInt, randomUUID } from 'node:crypto';
import { generateOtp, safeEqual, sha256 } from '../auth/crypto.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  TooManyRequestsError,
  ValidationError,
} from '../errors/AppError.js';
import { PROFILE_AVATARS, PROFILE_TYPES } from '../models/AppUser.js';

export const OTP_LENGTH = 4;
const DEFAULT_OTP_POLICY = {
  ttlMs: 5 * 60 * 1000,
  resendCooldownMs: 30 * 1000,
  maxResends: 3,
  maxAttempts: 5,
  // Max OTP requests per mobile number / email in the window below.
  maxRequestsPerWindow: 5,
  windowMs: 15 * 60 * 1000,
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const COUNTRY_CODE_PATTERN = /^\+[1-9]\d{0,3}$/;
const COUNTRY_BY_CODE = { '+91': 'India', '+1': 'United States', '+44': 'United Kingdom' };
const AVATAR_IDS = new Set(PROFILE_AVATARS.map(item => item.id));

const toIso = value => (value ? new Date(value).toISOString() : null);

export function formatUser(user) {
  const profiles = (user.profiles || []).map(profile => ({
    id: profile.profileId,
    name: profile.name,
    avatar: profile.avatar,
    type: profile.type,
    isPrimary: Boolean(profile.isPrimary),
    createdAt: toIso(profile.createdAt),
  }));
  return {
    id: String(user.id),
    accountId: user.accountId,
    fullName: user.fullName || '',
    email: user.email || null,
    countryCode: user.countryCode || null,
    mobile: user.mobile || null,
    country: user.country || '',
    emailVerified: Boolean(user.emailVerified),
    mobileVerified: Boolean(user.mobileVerified),
    authProviders: user.authProviders || [],
    status: user.status,
    profileSetupRequired: profiles.length === 0,
    profiles,
    createdAt: toIso(user.createdAt),
    lastLoginAt: toIso(user.lastLoginAt),
  };
}

function cleanFullName(value, { required }) {
  const name = String(value || '').trim().replace(/\s+/g, ' ');
  if (!name) {
    if (required) throw new ValidationError('Enter your full name.');
    return '';
  }
  if (name.length < 2 || name.length > 80) throw new ValidationError('Full name must be 2–80 characters.');
  return name;
}

/**
 * Normalizes the contact identity for a mobile/email OTP request.
 */
function readIdentity({ channel, countryCode = '+91', mobile, email }) {
  if (channel === 'mobile') {
    const code = String(countryCode || '+91').trim();
    if (!COUNTRY_CODE_PATTERN.test(code)) throw new ValidationError('Select a valid country code.');
    const digits = String(mobile || '').replace(/[\s-]/g, '');
    const valid = code === '+91' ? /^\d{10}$/.test(digits) : /^\d{6,14}$/.test(digits);
    if (!valid) {
      throw new ValidationError(
        code === '+91' ? 'Enter a valid 10-digit mobile number.' : 'Enter a valid mobile number.'
      );
    }
    return { channel, countryCode: code, mobile: digits, destination: `${code}${digits}`, display: `${code} ${digits}` };
  }
  if (channel === 'email') {
    const address = String(email || '').trim().toLowerCase();
    if (!EMAIL_PATTERN.test(address) || address.length > 254) {
      throw new ValidationError('Enter a valid email address.');
    }
    return { channel, email: address, destination: address, display: address };
  }
  throw new ValidationError('Choose mobile or email to continue.');
}

/**
 * Consumer-app authentication from the "Welcome to Bhiyu" screens: Login / Sign Up with a
 * mobile or email one-time password, Google quick sign-in, and first profile setup.
 */
export function createUserAuthService({
  store,
  sessions,
  sessionTtlMs,
  otpSender = null,
  verifyGoogleIdToken = null,
  exposeDevOtp = false,
  otpPolicy = {},
  now = () => Date.now(),
}) {
  const policy = { ...DEFAULT_OTP_POLICY, ...otpPolicy };

  const findByIdentity = identity =>
    identity.channel === 'mobile'
      ? store.findUserByMobile(identity.countryCode, identity.mobile)
      : store.findUserByEmail(identity.email);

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

  async function deliver(otpRequest, otp) {
    await otpSender.send({
      channel: otpRequest.channel,
      destination: otpRequest.destination,
      purpose: otpRequest.purpose,
      otp,
    });
  }

  function otpResponse(otpRequest, otp, display) {
    return {
      requestId: otpRequest.requestId,
      channel: otpRequest.channel,
      purpose: otpRequest.purpose,
      destination: display,
      otpLength: OTP_LENGTH,
      expiresInSeconds: Math.round(policy.ttlMs / 1000),
      resendAfterSeconds: Math.round(policy.resendCooldownMs / 1000),
      resendsRemaining: Math.max(0, policy.maxResends - (otpRequest.resendCount || 0)),
      ...(exposeDevOtp ? { devOtp: otp } : {}),
    };
  }

  const displayFor = otpRequest =>
    otpRequest.channel === 'mobile' ? `${otpRequest.countryCode} ${otpRequest.mobile}` : otpRequest.email;

  async function startSession(user, { isNewUser }, meta) {
    const session = await sessions.issue('user', user.id, sessionTtlMs, meta);
    const formatted = formatUser(user);
    return {
      ...session,
      isNewUser,
      profileSetupRequired: formatted.profileSetupRequired,
      user: formatted,
    };
  }

  function requireOtpDelivery() {
    if (!otpSender) {
      throw new ServiceUnavailableError(
        'OTP delivery is not configured on this server.',
        'OTP_DELIVERY_NOT_CONFIGURED'
      );
    }
  }

  return {
    getProfileOptions() {
      return { avatars: PROFILE_AVATARS, profileTypes: PROFILE_TYPES, defaultProfileType: PROFILE_TYPES[0] };
    },

    /**
     * Login → "Send Login OTP" and Sign Up → "Send Sign Up OTP" (mobile or email).
     */
    async sendOtp({ channel, purpose, countryCode, mobile, email, fullName }) {
      requireOtpDelivery();
      const identity = readIdentity({ channel, countryCode, mobile, email });
      const name = cleanFullName(fullName, { required: purpose === 'signup' });
      const existing = await findByIdentity(identity);

      if (purpose === 'login' && !existing) {
        throw new NotFoundError(
          channel === 'mobile'
            ? 'No Bhiyu account uses this mobile number. Create an account to continue.'
            : 'No Bhiyu account uses this email address. Create an account to continue.',
          'ACCOUNT_NOT_FOUND'
        );
      }
      if (purpose === 'signup' && existing) {
        throw new ConflictError(
          channel === 'mobile'
            ? 'This mobile number is already registered. Log in instead.'
            : 'This email address is already registered. Log in instead.',
          'ACCOUNT_EXISTS'
        );
      }
      if (existing) assertActive(existing);

      const recent = await store.countOtpsSince(identity.destination, new Date(now() - policy.windowMs));
      if (recent >= policy.maxRequestsPerWindow) {
        throw new TooManyRequestsError('Too many code requests. Try again in a few minutes.', 'OTP_RATE_LIMITED', {
          retryAfterSeconds: Math.round(policy.windowMs / 1000),
        });
      }

      const otp = generateOtp(OTP_LENGTH);
      const requestId = randomUUID();
      const sentAt = new Date(now());
      const otpRequest = await store.createOtp({
        requestId,
        channel: identity.channel,
        purpose,
        destination: identity.destination,
        countryCode: identity.countryCode,
        mobile: identity.mobile,
        email: identity.email,
        fullName: name,
        otpHash: sha256(`${requestId}:${otp}`),
        expiresAt: new Date(now() + policy.ttlMs),
        attempts: 0,
        resendCount: 0,
        lastSentAt: sentAt,
        consumedAt: null,
      });
      await deliver(otpRequest, otp);
      return otpResponse(otpRequest, otp, identity.display);
    },

    /**
     * "Didn't receive the code? Resend Code" — issues a fresh code for the same request.
     */
    async resendOtp({ requestId }) {
      requireOtpDelivery();
      const otpRequest = await store.findOtp(String(requestId || ''));
      if (!otpRequest || otpRequest.consumedAt) {
        throw new NotFoundError('This verification request has ended. Request a new code.', 'OTP_REQUEST_NOT_FOUND');
      }
      const waitMs = new Date(otpRequest.lastSentAt).getTime() + policy.resendCooldownMs - now();
      if (waitMs > 0) {
        const retryAfterSeconds = Math.ceil(waitMs / 1000);
        throw new TooManyRequestsError(`Wait ${retryAfterSeconds} seconds before requesting a new code.`, 'OTP_RESEND_TOO_SOON', {
          retryAfterSeconds,
        });
      }
      if ((otpRequest.resendCount || 0) >= policy.maxResends) {
        throw new TooManyRequestsError('You have reached the resend limit. Start again to get a new code.', 'OTP_RESEND_LIMIT');
      }

      const otp = generateOtp(OTP_LENGTH);
      const updated = await store.updateOtp(otpRequest.requestId, {
        otpHash: sha256(`${otpRequest.requestId}:${otp}`),
        expiresAt: new Date(now() + policy.ttlMs),
        attempts: 0,
        resendCount: (otpRequest.resendCount || 0) + 1,
        lastSentAt: new Date(now()),
      });
      await deliver(updated, otp);
      return otpResponse(updated, otp, displayFor(updated));
    },

    /**
     * "Verify & Continue" — checks the 4-digit code, then logs in or creates the account.
     */
    async verifyOtp({ requestId, otp }, meta = {}) {
      const otpRequest = await store.findOtp(String(requestId || ''));
      if (!otpRequest || otpRequest.consumedAt) {
        throw new NotFoundError('This verification request has ended. Request a new code.', 'OTP_REQUEST_NOT_FOUND');
      }
      if (new Date(otpRequest.expiresAt).getTime() <= now()) {
        throw new ValidationError('This code has expired. Tap Resend Code to get a new one.', 'OTP_EXPIRED');
      }
      if ((otpRequest.attempts || 0) >= policy.maxAttempts) {
        throw new TooManyRequestsError('Too many incorrect codes. Tap Resend Code to get a new one.', 'OTP_TOO_MANY_ATTEMPTS');
      }

      const code = String(otp || '').trim();
      if (!/^\d+$/.test(code) || !safeEqual(sha256(`${otpRequest.requestId}:${code}`), otpRequest.otpHash)) {
        const updated = await store.incrementOtpAttempts(otpRequest.requestId);
        const attemptsRemaining = Math.max(0, policy.maxAttempts - (updated?.attempts ?? policy.maxAttempts));
        throw new ValidationError('That code is not correct. Check it and try again.', 'OTP_INVALID', { attemptsRemaining });
      }
      if (!(await store.consumeOtp(otpRequest.requestId))) {
        throw new NotFoundError('This verification request has ended. Request a new code.', 'OTP_REQUEST_NOT_FOUND');
      }

      const identity = {
        channel: otpRequest.channel,
        countryCode: otpRequest.countryCode,
        mobile: otpRequest.mobile,
        email: otpRequest.email,
      };
      const verifiedField = otpRequest.channel === 'mobile' ? 'mobileVerified' : 'emailVerified';
      const existing = await findByIdentity(identity);

      if (otpRequest.purpose === 'login') {
        if (!existing) throw new NotFoundError('This account no longer exists. Create an account to continue.', 'ACCOUNT_NOT_FOUND');
        assertActive(existing);
        const user = await store.updateUser(existing.id, { [verifiedField]: true, lastLoginAt: new Date(now()) });
        return startSession(user, { isNewUser: false }, meta);
      }

      if (existing) {
        throw new ConflictError('This account is already registered. Log in instead.', 'ACCOUNT_EXISTS');
      }
      const user = await store.createUser({
        accountId: await newAccountId(),
        fullName: otpRequest.fullName || '',
        ...(otpRequest.channel === 'mobile'
          ? { countryCode: otpRequest.countryCode, mobile: otpRequest.mobile, country: COUNTRY_BY_CODE[otpRequest.countryCode] || '' }
          : { email: otpRequest.email, country: '' }),
        emailVerified: otpRequest.channel === 'email',
        mobileVerified: otpRequest.channel === 'mobile',
        authProviders: [otpRequest.channel],
        status: 'active',
        profiles: [],
        lastLoginAt: new Date(now()),
      });
      return startSession(user, { isNewUser: true }, meta);
    },

    /**
     * "Continue with Google" — signs in, links Google to an account with the same verified email,
     * or creates a new account.
     */
    async signInWithGoogle({ idToken }, meta = {}) {
      if (!verifyGoogleIdToken) {
        throw new ServiceUnavailableError('Google sign-in is not configured on this server.', 'GOOGLE_SIGNIN_NOT_CONFIGURED');
      }
      const claims = await verifyGoogleIdToken(String(idToken || ''));

      let user = await store.findUserByGoogleId(claims.sub);
      if (user) {
        assertActive(user);
        user = await store.updateUser(user.id, { lastLoginAt: new Date(now()) });
        return startSession(user, { isNewUser: false }, meta);
      }

      if (claims.email && claims.emailVerified) {
        const byEmail = await store.findUserByEmail(claims.email);
        if (byEmail) {
          assertActive(byEmail);
          user = await store.updateUser(byEmail.id, {
            googleId: claims.sub,
            emailVerified: true,
            authProviders: [...new Set([...(byEmail.authProviders || []), 'google'])],
            fullName: byEmail.fullName || claims.name || '',
            lastLoginAt: new Date(now()),
          });
          return startSession(user, { isNewUser: false }, meta);
        }
      }

      user = await store.createUser({
        accountId: await newAccountId(),
        fullName: String(claims.name || '').trim().slice(0, 80),
        ...(claims.email && claims.emailVerified ? { email: claims.email, emailVerified: true } : {}),
        googleId: claims.sub,
        country: '',
        authProviders: ['google'],
        status: 'active',
        profiles: [],
        lastLoginAt: new Date(now()),
      });
      return startSession(user, { isNewUser: true }, meta);
    },

    /** Returns the formatted user for a valid session token, or null. */
    async authenticate(token) {
      const session = await sessions.resolve('user', token);
      if (!session) return null;
      const user = await store.findUserById(session.subjectId);
      return user && user.status === 'active' ? formatUser(user) : null;
    },

    /**
     * "Set up your profile" → Continue. Creates the primary viewing profile once per account.
     */
    async setupProfile(userId, { avatar, name, profileType = PROFILE_TYPES[0] }) {
      if (!AVATAR_IDS.has(avatar)) {
        throw new ValidationError(`Choose an avatar. Allowed values: ${[...AVATAR_IDS].join(', ')}.`);
      }
      if (!PROFILE_TYPES.includes(profileType)) {
        throw new ValidationError(`Invalid profile type. Allowed values: ${PROFILE_TYPES.join(', ')}.`);
      }
      const profileName = cleanFullName(name, { required: true });
      const user = await store.findUserById(userId);
      if (!user) throw new NotFoundError('Account not found.', 'ACCOUNT_NOT_FOUND');

      const updated = await store.setFirstProfile(
        user.id,
        {
          profileId: randomUUID(),
          name: profileName,
          avatar,
          type: profileType,
          isPrimary: true,
          createdAt: new Date(now()),
        },
        user.fullName ? {} : { fullName: profileName }
      );
      if (!updated) {
        throw new ConflictError('Your profile is already set up.', 'PROFILE_ALREADY_SETUP');
      }
      return formatUser(updated);
    },

    logout: token => sessions.revoke(token),
  };
}
