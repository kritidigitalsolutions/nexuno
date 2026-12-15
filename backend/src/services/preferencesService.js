import { hashPassword, verifyPassword } from '../auth/crypto.js';
import { ForbiddenError, TooManyRequestsError, ValidationError } from '../errors/AppError.js';
import { AGE_RATINGS } from '../models/Content.js';

export const APP_LANGUAGES = ['Hindi', 'English', 'Tamil', 'Telugu', 'Bengali', 'Marathi', 'Kannada'];
export const VIDEO_QUALITY_OPTIONS = ['Auto', '1080p', '720p', '480p', '360p', 'Data Saver'];
export const SUBTITLE_OPTIONS = ['Off', ...APP_LANGUAGES];

/** Defaults for every setting on the My Space preference screens. */
export const DEFAULT_PREFERENCES = Object.freeze({
  playback: {
    videoQuality: 'Auto',
    autoplayNextEpisode: true,
    skipIntro: true,
    previewAutoplay: false,
    pictureInPicture: false,
    audioLanguage: 'Hindi',
    subtitleLanguage: 'Off',
    alwaysShowSubtitles: false,
    dataSaver: false,
  },
  notifications: {
    all: true,
    newReleases: true,
    newEpisodes: true,
    continueWatching: false,
    billing: false,
    offers: false,
  },
  language: {
    appLanguage: 'English',
    contentLanguages: ['Hindi', 'English'],
  },
  parental: {
    enabled: false,
    allowedRating: 'A',
    requirePinForMature: false,
    kidsProfileLock: false,
  },
  theme: 'dark',
});

const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCK_MS = 15 * 60 * 1000;

const booleanKeys = {
  playback: ['autoplayNextEpisode', 'skipIntro', 'previewAutoplay', 'pictureInPicture', 'alwaysShowSubtitles', 'dataSaver'],
  notifications: ['all', 'newReleases', 'newEpisodes', 'continueWatching', 'billing', 'offers'],
  parental: ['enabled', 'requirePinForMature', 'kidsProfileLock'],
};

function oneOf(value, options, label) {
  if (!options.includes(value)) throw new ValidationError(`${label} must be one of: ${options.join(', ')}.`);
  return value;
}

/** Stored preferences merged over the defaults. The parental PIN hash never leaves the server. */
export function readPreferences(user) {
  const stored = user?.preferences || {};
  const parental = { ...DEFAULT_PREFERENCES.parental, ...stored.parental };
  return {
    playback: { ...DEFAULT_PREFERENCES.playback, ...stored.playback },
    notifications: { ...DEFAULT_PREFERENCES.notifications, ...stored.notifications },
    language: { ...DEFAULT_PREFERENCES.language, ...stored.language },
    parental: {
      enabled: parental.enabled,
      allowedRating: parental.allowedRating,
      requirePinForMature: parental.requirePinForMature,
      kidsProfileLock: parental.kidsProfileLock,
      pinSet: Boolean(parental.pinHash),
    },
    theme: stored.theme || DEFAULT_PREFERENCES.theme,
  };
}

/**
 * My Space settings, stored on the user record (works with MongoDB and the local file store):
 * Playback Preferences, Notification Settings, Language Preferences, Parental Controls and theme.
 */
export function createPreferencesService({ store, now = () => Date.now() }) {
  async function save(userId, section, patch) {
    const user = await store.findUserById(userId);
    const stored = user.preferences || {};
    const preferences = { ...stored, [section]: section === 'theme' ? patch : { ...stored[section], ...patch } };
    return readPreferences(await store.updateUser(userId, { preferences }));
  }

  function pickBooleans(section, body, patch) {
    for (const key of booleanKeys[section]) if (typeof body[key] === 'boolean') patch[key] = body[key];
    return patch;
  }

  return {
    async get(userId) {
      return readPreferences(await store.findUserById(userId));
    },

    /** Playback Preferences → Save Preferences. Also used by the player's settings sheets. */
    updatePlayback(userId, body) {
      const patch = pickBooleans('playback', body, {});
      if (body.videoQuality !== undefined) patch.videoQuality = oneOf(body.videoQuality, VIDEO_QUALITY_OPTIONS, 'Video quality');
      if (body.audioLanguage !== undefined) patch.audioLanguage = oneOf(body.audioLanguage, APP_LANGUAGES, 'Audio language');
      if (body.subtitleLanguage !== undefined) {
        patch.subtitleLanguage = oneOf(body.subtitleLanguage, SUBTITLE_OPTIONS, 'Subtitle language');
      }
      return save(userId, 'playback', patch);
    },

    /** Notification Settings → Save Notification Preferences. */
    updateNotifications(userId, body) {
      return save(userId, 'notifications', pickBooleans('notifications', body, {}));
    },

    /** Language Preferences → Save Language Preferences. */
    updateLanguage(userId, body) {
      const patch = {};
      if (body.appLanguage !== undefined) patch.appLanguage = oneOf(body.appLanguage, APP_LANGUAGES, 'App language');
      if (body.contentLanguages !== undefined) {
        const languages = [...new Set(body.contentLanguages)];
        if (!languages.length) throw new ValidationError('Choose at least one content language.');
        languages.forEach(language => oneOf(language, APP_LANGUAGES, 'Content language'));
        patch.contentLanguages = languages;
      }
      return save(userId, 'language', patch);
    },

    /** "Turn on Light theme" toggle in My Space. */
    updateTheme(userId, theme) {
      return save(userId, 'theme', oneOf(theme, ['dark', 'light'], 'Theme'));
    },

    /**
     * Parental Controls: switches, allowed content rating and (optionally) a new 4-digit PIN.
     * Turning on "Require PIN for Mature Content" needs a PIN to be set.
     */
    async updateParental(userId, body) {
      const user = await store.findUserById(userId);
      const current = { ...DEFAULT_PREFERENCES.parental, ...user.preferences?.parental };
      const patch = pickBooleans('parental', body, {});
      if (body.allowedRating !== undefined) patch.allowedRating = oneOf(body.allowedRating, AGE_RATINGS, 'Allowed content rating');
      if (body.pin !== undefined) {
        if (!/^\d{4}$/.test(String(body.pin))) throw new ValidationError('Enter a 4-digit PIN.', 'INVALID_PIN_FORMAT');
        patch.pinHash = await hashPassword(String(body.pin));
        patch.pinAttempts = 0;
        patch.pinLockedUntil = null;
      }
      const requiresPin = patch.requirePinForMature ?? current.requirePinForMature;
      if (requiresPin && !(patch.pinHash || current.pinHash)) {
        throw new ValidationError('Set a 4-digit parental PIN first.', 'PARENTAL_PIN_NOT_SET');
      }
      return save(userId, 'parental', patch);
    },

    /**
     * Returns `ageRating => boolean`: may the user play a title with this rating without entering
     * the parental PIN? (Titles that need the PIN play only through the Play API with the PIN.)
     */
    async ratingCheck(userId) {
      const user = await store.findUserById(userId);
      const parental = { ...DEFAULT_PREFERENCES.parental, ...user?.preferences?.parental };
      if (!parental.enabled) return () => true;
      const allowed = AGE_RATINGS.indexOf(parental.allowedRating);
      return ageRating => !ageRating || AGE_RATINGS.indexOf(ageRating) <= allowed;
    },

    /**
     * Checks whether the user may play a title with `ageRating`. Titles above the allowed rating
     * need the parental PIN when "Require PIN for Mature Content" is on, otherwise they are blocked.
     */
    async assertCanWatch(userId, ageRating, pin) {
      const user = await store.findUserById(userId);
      const parental = { ...DEFAULT_PREFERENCES.parental, ...user.preferences?.parental };
      if (!parental.enabled || !ageRating) return;
      if (AGE_RATINGS.indexOf(ageRating) <= AGE_RATINGS.indexOf(parental.allowedRating)) return;
      if (!parental.requirePinForMature || !parental.pinHash) {
        throw new ForbiddenError('Parental controls block this title on your account.', 'CONTENT_RESTRICTED');
      }
      if (pin === undefined || pin === null || pin === '') {
        throw new ForbiddenError('Enter your parental PIN to watch this title.', 'PARENTAL_PIN_REQUIRED');
      }
      const lockedUntil = parental.pinLockedUntil ? new Date(parental.pinLockedUntil).getTime() : 0;
      if (lockedUntil > now()) {
        throw new TooManyRequestsError('Too many incorrect PINs. Try again later.', 'PARENTAL_PIN_LOCKED', {
          retryAfterSeconds: Math.ceil((lockedUntil - now()) / 1000),
        });
      }
      if (!(await verifyPassword(String(pin), parental.pinHash))) {
        const attempts = (parental.pinAttempts || 0) + 1;
        await save(
          userId,
          'parental',
          attempts >= MAX_PIN_ATTEMPTS ? { pinAttempts: 0, pinLockedUntil: new Date(now() + PIN_LOCK_MS) } : { pinAttempts: attempts }
        );
        throw new ForbiddenError('That parental PIN is incorrect.', 'PARENTAL_PIN_INVALID');
      }
      if (parental.pinAttempts) await save(userId, 'parental', { pinAttempts: 0 });
    },
  };
}
