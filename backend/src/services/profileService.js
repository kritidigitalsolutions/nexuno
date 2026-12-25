import mongoose from 'mongoose';
import { NotFoundError, ValidationError } from '../errors/AppError.js';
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
 * "Who's watching?": up to 5 profiles per account, each Kids, Teen or Adult. The selected profile is
 * kept on the session, so every device has its own and the app sends nothing extra: the catalog,
 * search, My List and history answer for that profile. Any profile can be selected at any time.
 */
export function createProfileService({ store, sessions, avatars = null }) {
  async function load(auth, profileId) {
    const user = await store.findUserById(auth.user.id);
    const profile = accountProfiles(user).find(item => item.id === profileId);
    if (!profile) throw new NotFoundError('This profile was not found.', 'PROFILE_NOT_FOUND');
    return { user, profile };
  }

  /** One profile as the app sees it. */
  const present = (profile, activeId) => ({
    ...profile,
    maxRating: PROFILE_MAX_RATING[profile.type],
    isActive: profile.id === activeId,
    // The parental PIN was removed. Always false, so app builds that still read it keep working.
    pinRequired: false,
  });

  return {
    /** The "Who's watching?" list. */
    async list(auth) {
      const user = await store.findUserById(auth.user.id);
      const activeId = auth.profile?.id ?? null;
      return {
        activeProfileId: activeId,
        profileSelected: auth.profileSelected,
        maxProfiles: MAX_PROFILES,
        items: accountProfiles(user).map(profile => present(profile, activeId)),
      };
    },

    async create(auth, { name, type, avatar }, { baseUrl = '' } = {}) {
      const user = await store.findUserById(auth.user.id);
      const profiles = user.profiles || [];
      if (profiles.length + 1 >= MAX_PROFILES) {
        throw new ValidationError(`You can have up to ${MAX_PROFILES} profiles.`, 'PROFILE_LIMIT_REACHED');
      }
      const profile = {
        id: new mongoose.Types.ObjectId().toHexString(),
        name: cleanName(name, 'profile name'),
        type: cleanProfileType(type),
        ...(avatar ? await resolveAvatar(avatars, avatar, baseUrl) : { avatar: '', avatarUrl: '' }),
      };
      const saved = await store.updateUser(user.id, { profiles: [...profiles, profile] });
      return present(sessionProfile(saved, profile.id), auth.profile?.id);
    },

    /** Name, type or avatar of any profile, the main one included. Send only what changed. */
    async update(auth, profileId, { name, type, avatar }, { baseUrl = '' } = {}) {
      const { user, profile } = await load(auth, profileId);
      const patch = {
        ...(name !== undefined ? { name: cleanName(name, 'profile name') } : {}),
        ...(type !== undefined ? { type: cleanProfileType(type) } : {}),
        ...(avatar ? await resolveAvatar(avatars, avatar, baseUrl) : {}),
      };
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
    async select(auth, profileId) {
      const { profile } = await load(auth, profileId);
      await sessions.setProfile(auth.token, profile.id);
      return present(profile, profile.id);
    },

    async idsOf(userId) {
      return accountProfiles(await store.findUserById(userId)).map(profile => profile.id);
    },
  };
}
