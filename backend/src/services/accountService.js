import { Subscription } from '../models/Subscription.js';

/**
 * Deletes a viewer account, for Delete Account in the app and for the Studio Panel's Users page.
 * Goes: the account and its sessions, its profiles with their My List and history, notification
 * reads and push devices. Stays: payment records (an active plan is cancelled) and the sign-in log.
 */
export function createAccountService({ users, profileService, libraryService, pushService, now = () => Date.now() }) {
  return {
    /** `database: false` for the local file store, which only has the account itself. */
    async deleteAccount(userId, { database = true } = {}) {
      if (database) {
        await libraryService.deleteUserData(userId, await profileService.idsOf(userId));
        await pushService.removeAllDevices(userId);
        await Subscription.updateMany(
          { user: userId, status: 'active' },
          { $set: { status: 'cancelled', cancelledAt: new Date(now()) } }
        );
      }
      await users.deleteAccount(userId);
    },
  };
}
