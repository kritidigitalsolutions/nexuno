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
  },
  theme: 'dark',
});

const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCK_MS = 15 * 60 * 1000;

const booleanKeys = {
  playback: ['autoplayNextEpisode', 'skipIntro', 'previewAutoplay', 'pictureInPicture', 'alwaysShowSubtitles', 'dataSaver'],
  notifications: ['all', 'newReleases', 'newEpisodes', 'continueWatching', 'billing', 'offers'],
  parental: ['enabled'],
};

function oneOf(value, options, label) {
  if (!options.includes(value)) throw new ValidationError(`${label} must be one of: ${options.join(', ')}.`);
  return value;
}

/**
 * Labels of the app's "Allowed Content Rating" dropdown, and the age rating each one means. Keys are
 * lower case without spaces or punctuation. "All Ages" and "Kids" are the strictest choice: only
 * titles suitable for everyone.
 */
const ALLOWED_RATING_ALIASES = new Map([
  ['all', 'U'],
  ['allages', 'U'],
  ['kid', 'U'],
  ['kids', 'U'],
  ['adult', 'A'],
  ['adults', 'A'],
  ['aadults', 'A'],
  ...AGE_RATINGS.map(rating => [ratingKey(rating), rating]),
]);

function ratingKey(value) {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Age rating from the app's value: a rating ("U/A 13+") or a dropdown label ("All Ages", "A - Adults"). */
function cleanAllowedRating(value) {
  const rating = ALLOWED_RATING_ALIASES.get(ratingKey(value));
  if (!rating) throw new ValidationError(`Allowed content rating must be one of: All Ages, Kids, ${AGE_RATINGS.join(', ')}.`);
  return rating;
}

/** Settings merged over the built-in defaults: the Studio Panel's Settings page, or one viewer's. */
export function mergePreferences(stored, defaults = DEFAULT_PREFERENCES) {
  const parental = { ...defaults.parental, ...stored?.parental };
  return {
    playback: { ...defaults.playback, ...stored?.playback },
    notifications: { ...defaults.notifications, ...stored?.notifications },
    language: { ...defaults.language, ...stored?.language },
    parental: {
      enabled: parental.enabled,
      allowedRating: parental.allowedRating,
      // Not a feature: the PIN guards Adult profiles, not single titles. Kept for app builds that read it.
      requirePinForMature: false,
      kidsProfileLock: Boolean(parental.kidsProfileLock),
      pinSet: false,
    },
    theme: stored?.theme || defaults.theme,
  };
}

/**
 * A viewer's preferences: their own choices over the defaults set in the Studio Panel. Of the parental
 * PIN only `pinSet` is told, and the Kids Profile Lock counts only with a PIN.
 */
export function readPreferences(user, defaults) {
  const preferences = mergePreferences(user?.preferences, defaults);
  const pinSet = Boolean(user?.parentalPinHash);
  return { ...preferences, parental: { ...preferences.parental, pinSet, kidsProfileLock: pinSet && preferences.parental.kidsProfileLock } };
}

function pickBooleans(section, body) {
  return Object.fromEntries(booleanKeys[section].filter(key => typeof body[key] === 'boolean').map(key => [key, body[key]]));
}

/** Checks one settings screen and returns only its known fields. */
const cleanSection = {
  playback(body) {
    const patch = pickBooleans('playback', body);
    if (body.videoQuality !== undefined) patch.videoQuality = oneOf(body.videoQuality, VIDEO_QUALITY_OPTIONS, 'Video quality');
    if (body.audioLanguage !== undefined) patch.audioLanguage = oneOf(body.audioLanguage, APP_LANGUAGES, 'Audio language');
    if (body.subtitleLanguage !== undefined) {
      patch.subtitleLanguage = oneOf(body.subtitleLanguage, SUBTITLE_OPTIONS, 'Subtitle language');
    }
    return patch;
  },
  notifications: body => pickBooleans('notifications', body),
  language(body) {
    const patch = {};
    if (body.appLanguage !== undefined) patch.appLanguage = oneOf(body.appLanguage, APP_LANGUAGES, 'App language');
    if (body.contentLanguages !== undefined) {
      const languages = [...new Set(body.contentLanguages)];
      if (!languages.length) throw new ValidationError('Choose at least one content language.');
      languages.forEach(language => oneOf(language, APP_LANGUAGES, 'Content language'));
      patch.contentLanguages = languages;
    }
    return patch;
  },
  parental(body) {
    const patch = pickBooleans('parental', body);
    if (body.allowedRating !== undefined) patch.allowedRating = cleanAllowedRating(body.allowedRating);
    return patch;
  },
  theme: value => oneOf(value, ['dark', 'light'], 'Theme'),
};

/** Checks several screens at once (`{ playback, notifications, language, parental, theme }`). */
export function cleanPreferences(body) {
  return Object.fromEntries(
    Object.keys(cleanSection).filter(section => body[section] !== undefined).map(section => [section, cleanSection[section](body[section])])
  );
}

/** The stored form of a new parental PIN; it also ends a lock after wrong tries. */
async function newPin(value) {
  const pin = String(value ?? '').trim();
  if (!/^\d{4}$/.test(pin)) throw new ValidationError('Enter a 4-digit PIN.', 'INVALID_PIN_FORMAT');
  return { parentalPinHash: await hashPassword(pin), parentalPinAttempts: 0, parentalPinLockedUntil: null };
}

/**
 * My Space settings, stored on the user record (works with MongoDB and the local file store):
 * Playback Preferences, Notification Settings, Language Preferences, Parental Controls and theme.
 * `defaults` answers what a viewer has until they choose something else.
 */
export function createPreferencesService({ store, defaults = async () => DEFAULT_PREFERENCES, now = () => Date.now() }) {
  async function savePatch(userId, section, patch, account = {}) {
    const user = await store.findUserById(userId);
    const stored = user.preferences || {};
    const preferences = { ...stored, [section]: section === 'theme' ? patch : { ...stored[section], ...patch } };
    return readPreferences(await store.updateUser(userId, { ...account, preferences }), await defaults());
  }
  const save = (userId, section, body) => savePatch(userId, section, cleanSection[section](body));

  async function get(userId) {
    return readPreferences(await store.findUserById(userId), await defaults());
  }

  async function ratingCheck(userId) {
    const { parental } = await get(userId);
    if (!parental.enabled) return () => true;
    const allowed = AGE_RATINGS.indexOf(parental.allowedRating);
    return ageRating => !ageRating || AGE_RATINGS.indexOf(ageRating) <= allowed;
  }

  return {
    get,

    /** Playback Preferences → Save Preferences. Also used by the player's settings sheets. */
    updatePlayback: (userId, body) => save(userId, 'playback', body),

    /** Notification Settings → Save Notification Preferences. */
    updateNotifications: (userId, body) => save(userId, 'notifications', body),

    /** Language Preferences → Save Language Preferences. */
    updateLanguage: (userId, body) => save(userId, 'language', body),

    /** "Turn on Light theme" toggle in My Space. */
    updateTheme: (userId, theme) => save(userId, 'theme', theme),

    /**
     * Parental Controls: the switch, the allowed content rating, the Kids Profile Lock and a new
     * 4-digit PIN. An empty `pin` keeps the saved one; the lock needs a PIN.
     */
    async updateParental(userId, body) {
      const patch = cleanSection.parental(body);
      const pin = String(body.pin ?? '').trim();
      const account = pin ? await newPin(pin) : {};
      if (typeof body.kidsProfileLock === 'boolean') patch.kidsProfileLock = body.kidsProfileLock;
      if (patch.kidsProfileLock && !pin && !(await get(userId)).parental.pinSet) {
        throw new ValidationError('Set a 4-digit Parental PIN first.', 'PARENTAL_PIN_NOT_SET');
      }
      return savePatch(userId, 'parental', patch, account);
    },

    /**
     * Forgot PIN: a new PIN in place of the saved one; the other settings stay. `confirm` proves who
     * asks, and runs after the PIN is found to be usable, so a typing mistake does not use up the code.
     */
    async replacePin(userId, pin, confirm) {
      await this.assertPinSet(userId);
      const account = await newPin(pin);
      await confirm();
      await store.updateUser(userId, account);
      return this.profileLock(userId);
    },

    async assertPinSet(userId) {
      if (!(await get(userId)).parental.pinSet) {
        throw new ValidationError('This account has no Parental PIN. Set one in Parental Controls.', 'PARENTAL_PIN_NOT_SET');
      }
    },

    /** Is there a PIN, and is the Kids Profile Lock working (it needs Parental Controls on and a PIN)? */
    async profileLock(userId) {
      const { parental } = await get(userId);
      return { pinConfigured: parental.pinSet, kidsProfileLock: parental.enabled && parental.kidsProfileLock };
    },

    /** Checks the Parental PIN; 5 wrong tries lock it for 15 minutes, for the whole account. */
    async assertPin(userId, pin, askMessage = 'Enter your Parental PIN to continue.') {
      if (!pin) throw new ForbiddenError(askMessage, 'PARENTAL_PIN_REQUIRED');
      const lock = () => store.updateUser(userId, { parentalPinLockedUntil: new Date(now() + PIN_LOCK_MS) });
      const user = await store.takePinAttempt(userId, MAX_PIN_ATTEMPTS, new Date(now()));
      if (!user) {
        const { parentalPinLockedUntil } = await store.findUserById(userId);
        // No end yet: the request that used the last try is still comparing, or stopped half way.
        const until = parentalPinLockedUntil ?? (await lock()).parentalPinLockedUntil;
        throw new TooManyRequestsError('Too many incorrect PIN attempts. Try again later.', 'PARENTAL_PIN_LOCKED', {
          retryAfterSeconds: Math.max(1, Math.ceil((new Date(until).getTime() - now()) / 1000)),
        });
      }
      if (!(await verifyPassword(pin, user.parentalPinHash))) {
        if (user.parentalPinAttempts >= MAX_PIN_ATTEMPTS) await lock();
        throw new ForbiddenError('Incorrect PIN.', 'PARENTAL_PIN_INVALID');
      }
      await store.updateUser(userId, { parentalPinAttempts: 0, parentalPinLockedUntil: null });
    },

    /** Returns `ageRating => boolean`: do Parental Controls let the user play a title with this rating? */
    ratingCheck,

    /** Refuses a title above the allowed rating. */
    async assertCanWatch(userId, ageRating) {
      if (!(await ratingCheck(userId))(ageRating)) {
        throw new ForbiddenError('Parental controls block this title on your account.', 'CONTENT_RESTRICTED');
      }
    },
  };
}
