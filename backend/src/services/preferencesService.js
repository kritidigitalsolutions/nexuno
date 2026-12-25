import { ForbiddenError, ValidationError } from '../errors/AppError.js';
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

/** Stored preferences merged over the defaults. */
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
      // The parental PIN was removed. Always false, so app builds that still read these keep working.
      requirePinForMature: false,
      kidsProfileLock: false,
      pinSet: false,
    },
    theme: stored.theme || DEFAULT_PREFERENCES.theme,
  };
}

/**
 * My Space settings, stored on the user record (works with MongoDB and the local file store):
 * Playback Preferences, Notification Settings, Language Preferences, Parental Controls and theme.
 */
export function createPreferencesService({ store }) {
  async function save(userId, section, patch) {
    const user = await store.findUserById(userId);
    const stored = user.preferences || {};
    const preferences = { ...stored, [section]: section === 'theme' ? patch : { ...stored[section], ...patch } };
    return readPreferences(await store.updateUser(userId, { preferences }));
  }

  async function ratingCheck(userId) {
    const { parental } = readPreferences(await store.findUserById(userId));
    if (!parental.enabled) return () => true;
    const allowed = AGE_RATINGS.indexOf(parental.allowedRating);
    return ageRating => !ageRating || AGE_RATINGS.indexOf(ageRating) <= allowed;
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

    /** Parental Controls: the switch and the allowed content rating. */
    updateParental(userId, body) {
      const patch = pickBooleans('parental', body, {});
      if (body.allowedRating !== undefined) patch.allowedRating = cleanAllowedRating(body.allowedRating);
      return save(userId, 'parental', patch);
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
