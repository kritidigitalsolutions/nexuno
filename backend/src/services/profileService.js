import mongoose from 'mongoose';
import { ForbiddenError, NotFoundError, ValidationError } from '../errors/AppError.js';
import { MAX_PROFILES } from '../models/AppUser.js';
import {
  accountProfiles,
  cleanName,
  cleanProfileType,
  PROFILE_MAX_RATING,
  resolveAvatar,
  sessionProfile,
} from './profileFields.js';

/**
 * "Who's watching?": up to 5 profiles per account, each Kids, Teen or Adult; `profileLimit` answers a
 * lower number when the user's plan has one. The selected profile is kept on the session, so every
 * device has its own and the app sends nothing extra: the catalog, search, My List and history answer
 * for that profile.
 *
 * A Kids or Teen profile cannot create or change an Adult one. With the Kids Profile Lock on, the
 * parental PIN allows it, and is also needed to switch to an Adult profile or to change the lock.
 * From an Adult profile, and between Kids and Teen, nothing is asked.
 */
export function createProfileService({ store, sessions, preferences, avatars = null, profileLimit = async () => MAX_PROFILES }) {
  // No profile (the selected one was deleted) counts as a child's: deleting it must not open the lock.
  const isAdult = auth => auth.profile?.type === 'Adult';

  /** With the lock on, asks a Kids or Teen profile for the PIN. Answers whether the lock is on. */
  async function assertUnlocked(auth, pin, askMessage) {
    const { kidsProfileLock } = await preferences.profileLock(auth.user.id);
    if (kidsProfileLock && !isAdult(auth)) await preferences.assertPin(auth.user.id, pin, askMessage);
    return kidsProfileLock;
  }
  const SAVE_ADULT = 'Parental PIN is required to create or modify an Adult profile.';

  /** Creating or changing an Adult profile. */
  async function assertCanSaveAdult(auth, pin, forbidden) {
    if (isAdult(auth)) return;
    const allowed = (await assertUnlocked(auth, pin, SAVE_ADULT)) || !auth.profile;
    if (!allowed) throw new ForbiddenError(forbidden, 'ADULT_PROFILE_FORBIDDEN');
  }

  async function load(auth, profileId) {
    const user = await store.findUserById(auth.user.id);
    const profile = accountProfiles(user).find(item => item.id === profileId);
    if (!profile) throw new NotFoundError('This profile was not found.', 'PROFILE_NOT_FOUND');
    return { user, profile };
  }

  /** One profile as the app sees it. */
  const present = (profile, activeId, pinRequired = false) => ({
    ...profile,
    maxRating: PROFILE_MAX_RATING[profile.type],
    isActive: profile.id === activeId,
    pinRequired,
  });
  /** Does selecting a profile of this type from the session's profile need the PIN? */
  const needsPin = (auth, kidsProfileLock, type) => kidsProfileLock && !isAdult(auth) && type === 'Adult';

  return {
    /** The "Who's watching?" list. */
    async list(auth) {
      const user = await store.findUserById(auth.user.id);
      const activeId = auth.profile?.id ?? null;
      const { pinConfigured, kidsProfileLock } = await preferences.profileLock(user.id);
      return {
        activeProfileId: activeId,
        profileSelected: auth.profileSelected,
        maxProfiles: await profileLimit(user.id),
        pinConfigured,
        kidsProfileLock,
        items: accountProfiles(user).map(profile => present(profile, activeId, needsPin(auth, kidsProfileLock, profile.type))),
      };
    },

    async create(auth, { name, type, avatar }, { pin, baseUrl = '' } = {}) {
      const user = await store.findUserById(auth.user.id);
      const profiles = user.profiles || [];
      const limit = await profileLimit(user.id);
      if (profiles.length + 1 >= limit) {
        throw new ValidationError(
          limit === 1 ? 'Your plan has one profile.' : `You can have up to ${limit} profiles.`,
          'PROFILE_LIMIT_REACHED'
        );
      }
      const profile = {
        id: new mongoose.Types.ObjectId().toHexString(),
        name: cleanName(name, 'profile name'),
        type: cleanProfileType(type),
        ...(avatar ? await resolveAvatar(avatars, avatar, baseUrl) : { avatar: '', avatarUrl: '' }),
      };
      if (profile.type === 'Adult') await assertCanSaveAdult(auth, pin, 'Kids and Teen profiles cannot create an Adult profile.');
      const saved = await store.updateUser(user.id, { profiles: [...profiles, profile] });
      return present(sessionProfile(saved, profile.id), auth.profile?.id);
    },

    /** Name, type or avatar of any profile, the main one included. Send only what changed. */
    async update(auth, profileId, { name, type, avatar }, { pin, baseUrl = '' } = {}) {
      const { user, profile } = await load(auth, profileId);
      const patch = {
        ...(name !== undefined ? { name: cleanName(name, 'profile name') } : {}),
        ...(type !== undefined ? { type: cleanProfileType(type) } : {}),
        ...(avatar ? await resolveAvatar(avatars, avatar, baseUrl) : {}),
      };
      if (profile.type === 'Adult') await assertCanSaveAdult(auth, pin, 'Kids and Teen profiles cannot change an Adult profile.');
      else if (patch.type === 'Adult') await assertCanSaveAdult(auth, pin, 'Kids and Teen profiles cannot create an Adult profile.');
      let saved;
      if (profile.isMain) {
        const { name: profileName, type: profileType, ...artwork } = patch;
        saved = await store.updateUser(user.id, {
          ...artwork,
          ...(profileName !== undefined ? { profileName } : {}),
          ...(profileType !== undefined ? { profileType } : {}),
        });
      } else {
        saved = await store.updateUser(user.id, {
          profiles: user.profiles.map(item => (item.id === profileId ? { ...item, ...patch } : item)),
        });
      }
      return present(sessionProfile(saved, profileId), auth.profile?.id);
    },

    /** Removes a profile. A device still using it gets `403 PROFILE_REQUIRED` until it selects another. */
    async remove(auth, profileId) {
      const { user, profile } = await load(auth, profileId);
      if (profile.isMain) throw new ValidationError('The main profile cannot be deleted.', 'MAIN_PROFILE_REQUIRED');
      await store.updateUser(user.id, { profiles: user.profiles.filter(item => item.id !== profileId) });
    },

    /** Tap on a profile: this session watches with it from now on. */
    async select(auth, profileId, { pin } = {}) {
      const { profile } = await load(auth, profileId);
      if (profile.type === 'Adult') await assertUnlocked(auth, pin);
      await sessions.setProfile(auth.token, profile.id);
      return present(profile, profile.id);
    },

    /** Parental Controls: with the lock on, a Kids or Teen profile cannot switch it off or change the PIN. */
    assertUnlocked,

    /** "Set up your profile" sets the main profile's type; with the lock on it must not make an Adult one. */
    async assertCanSetUp(auth, type, pin) {
      if (cleanProfileType(type) === 'Adult') await assertUnlocked(auth, pin, SAVE_ADULT);
    },

    async idsOf(userId) {
      return accountProfiles(await store.findUserById(userId)).map(profile => profile.id);
    },
  };
}
