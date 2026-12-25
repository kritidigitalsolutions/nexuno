import { ValidationError } from '../errors/AppError.js';
import { PROFILE_AVATARS, PROFILE_TYPES } from '../models/AppUser.js';
import { AGE_RATINGS } from '../models/Content.js';

/**
 * Highest age rating each profile type can see. This is the one place to change what Kids and Teen
 * profiles get. Adult (18+) sees everything.
 */
export const PROFILE_MAX_RATING = { Kids: 'U/A 7+', Teen: 'U/A 16+', Adult: 'A' };

/**
 * Age ratings a profile type can see, or null for no limit (Adult). A title without a rating is not
 * in any list, so Kids and Teen profiles never see it.
 */
export function profileRatings(type) {
  if (type === 'Adult') return null;
  return AGE_RATINGS.slice(0, AGE_RATINGS.indexOf(PROFILE_MAX_RATING[type] ?? PROFILE_MAX_RATING.Kids) + 1);
}

/** Mongo filter for the ratings a viewer can see ({} for Adult). */
export const ratingFilter = ratings => (ratings ? { ageRating: { $in: ratings } } : {});

// "Personal" and "Family" are the types of accounts made before Kids / Teen / Adult.
const TYPE_ALIASES = new Map([
  ['adult', 'Adult'],
  ['adults', 'Adult'],
  ['personal', 'Adult'],
  ['family', 'Adult'],
  ['teen', 'Teen'],
  ['teens', 'Teen'],
  ['teener', 'Teen'],
  ['teenager', 'Teen'],
  ['kids', 'Kids'],
  ['kid', 'Kids'],
  ['child', 'Kids'],
  ['children', 'Kids'],
]);
const typeOf = value => TYPE_ALIASES.get(String(value ?? '').trim().toLowerCase());

/** Profile type from the app's value, in any letter case; empty → Adult. */
export function cleanProfileType(value) {
  if (!String(value ?? '').trim()) return 'Adult';
  const type = typeOf(value);
  if (!type) throw new ValidationError(`Profile type must be ${PROFILE_TYPES.join(', ')}.`, 'PROFILE_TYPE_INVALID');
  return type;
}

export function cleanName(value, label = 'full name') {
  const name = String(value || '').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 80) throw new ValidationError(`Enter your ${label} (2–80 characters).`);
  return name;
}

/**
 * Profile avatar: an avatar id from GET /avatars (Published in the Studio Panel), or one of the
 * built-in ids avatar-1 … avatar-6. The image link is stored with the profile.
 */
export async function resolveAvatar(avatars, avatar, baseUrl) {
  const value = String(avatar ?? '').trim();
  if (PROFILE_AVATARS.includes(value)) return { avatar: value, avatarUrl: '' };
  const found = value && avatars ? await avatars.resolveForProfile(value, baseUrl) : null;
  if (!found) throw new ValidationError('Choose an avatar from the list.', 'AVATAR_NOT_FOUND');
  return { avatar: found.id, avatarUrl: found.imageUrl };
}

const formatProfile = (profile, isMain) => ({
  id: profile.id,
  name: profile.name || '',
  avatar: profile.avatar || null,
  avatarUrl: profile.avatarUrl || null,
  type: typeOf(profile.type) ?? 'Adult',
  isMain,
});

/**
 * Every profile of an account, the main one first. The main profile is the account itself (name,
 * avatar and type from "Set up your profile") and has the account's id, so the list and history
 * saved before profiles existed belong to it.
 */
export function accountProfiles(user) {
  return [
    formatProfile(
      { id: user.id, name: user.profileName || user.fullName, avatar: user.avatar, avatarUrl: user.avatarUrl, type: user.profileType },
      true
    ),
    ...(user.profiles || []).map(profile => formatProfile(profile, false)),
  ];
}

/**
 * The profile a session is watching with: the main profile until one is selected, or null when the
 * selected profile was deleted (the app must ask who is watching; it never falls back to an adult).
 */
export function sessionProfile(user, profileId) {
  const profiles = accountProfiles(user);
  return profileId ? profiles.find(profile => profile.id === profileId) ?? null : profiles[0];
}
