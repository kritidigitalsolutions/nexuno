import { Subscription } from '../models/Subscription.js';

/**
 * What needs the account owner: a forgotten parental PIN, and deleting the account.
 *
 * Delete Account (the app, and the Studio Panel's Users page). Goes: the account and its sessions,
 * its profiles with their My List and history, notification reads and push devices. Stays: payment
 * records (an active plan is cancelled) and the sign-in log.
 */
export function createAccountService({ users, preferences, profileService, libraryService, pushService, now = () => Date.now() }) {
  return {
    /** Forgot PIN: a code to the account's mobile number or email. */
    async forgotPin(userId, options) {
      await preferences.assertPinSet(userId);
      return users.sendPinOtp(userId, options);
    },

    /** The code and the new PIN. */
    resetPin: (userId, { otp, pin }) => preferences.replacePin(userId, pin, () => users.usePinOtp(userId, otp)),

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
