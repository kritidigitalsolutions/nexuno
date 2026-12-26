import mongoose from 'mongoose';

/**
 * Built-in avatar ids (artwork bundled in the app). Avatars uploaded in the Studio Panel
 * (GET /api/app/avatars) are stored by their id instead.
 */
export const PROFILE_AVATARS = ['avatar-1', 'avatar-2', 'avatar-3', 'avatar-4', 'avatar-5', 'avatar-6'];

/** Profile types, youngest first. What each one can watch: services/profileFields.js. */
export const PROFILE_TYPES = ['Kids', 'Teen', 'Adult'];

/** Profiles per account, the main one included. */
export const MAX_PROFILES = 5;

/** Country / Region options on the account screen. */
export const COUNTRIES = ['India', 'United States', 'United Kingdom'];

/** A profile added on "Who's watching?". `id` is also the owner of its My List and history rows. */
const profileSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    type: { type: String, enum: PROFILE_TYPES, required: true },
    avatar: { type: String, trim: true, maxlength: 40, default: '' },
    avatarUrl: { type: String, trim: true, default: '' },
  },
  { _id: false, id: false }
);

const appUserSchema = new mongoose.Schema(
  {
    accountId: { type: String, required: true, unique: true },
    fullName: { type: String, trim: true, maxlength: 80, default: '' },
    email: { type: String, trim: true, lowercase: true, maxlength: 254 },
    countryCode: { type: String, trim: true },
    mobile: { type: String, trim: true },
    country: { type: String, enum: [...COUNTRIES, ''], default: '' },
    // Google account id ("sub") once the user has used Continue with Google.
    googleId: { type: String, trim: true },

    // Main profile ("Set up your profile" / "Edit Profile")
    profileName: { type: String, trim: true, maxlength: 80, default: '' },
    // Built-in id (avatar-1 … avatar-6) or a Studio Panel avatar id; avatarUrl is that avatar's image.
    avatar: { type: String, trim: true, maxlength: 40, default: '' },
    avatarUrl: { type: String, trim: true, default: '' },
    // Kids | Teen | Adult. Older accounts have Personal or Family, which count as Adult.
    profileType: { type: String, default: 'Adult' },
    dateOfBirth: { type: String, default: '' },
    profileCompleted: { type: Boolean, default: false },
    // The other profiles of the account.
    profiles: { type: [profileSchema], default: undefined },

    status: { type: String, enum: ['active', 'blocked'], default: 'active' },
    lastLoginAt: { type: Date, default: null },

    // Activity, as in the reference backend (throttled updates from the auth guard).
    lastActiveAt: { type: Date, default: null },
    loginCount: { type: Number, default: 0 },
    // Latest FCM token of the user's devices, as in the reference backend (fcmToken /
    // fcmTokenUpdatedAt). Every device is in device_tokens (models/DeviceToken.js); pushes use that.
    fcmToken: { type: String, default: '' },
    fcmTokenUpdatedAt: { type: Date, default: null },

    // Playback, notification, language and parental-control settings from My Space. Stored as one
    // object; missing keys take the defaults in services/preferencesService.js.
    preferences: { type: mongoose.Schema.Types.Mixed, default: undefined },

    // Parental PIN (bcrypt), and the wrong tries since the last correct one. Kept out of
    // `preferences`, which is saved as a whole, so a settings change cannot reset the tries.
    parentalPinHash: { type: String },
    parentalPinAttempts: { type: Number, default: 0 },
    parentalPinLockedUntil: { type: Date, default: null },
  },
  {
    collection: 'app_users',
    timestamps: true,
  }
);

// One account per email and per mobile number; accounts without that field are ignored.
appUserSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } });
appUserSchema.index({ googleId: 1 }, { unique: true, partialFilterExpression: { googleId: { $type: 'string' } } });
appUserSchema.index(
  { countryCode: 1, mobile: 1 },
  { unique: true, partialFilterExpression: { mobile: { $type: 'string' } } }
);

export const AppUser = mongoose.models.AppUser || mongoose.model('AppUser', appUserSchema);
