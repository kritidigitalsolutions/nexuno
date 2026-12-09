import mongoose from 'mongoose';

/** Avatar choices on the "Set up your profile" / "Edit Profile" screens, in display order. */
export const PROFILE_AVATARS = ['avatar-1', 'avatar-2', 'avatar-3', 'avatar-4', 'avatar-5', 'avatar-6'];

/** Profile types on the "Set up your profile" screen. */
export const PROFILE_TYPES = ['Personal', 'Kids'];

/** Country / Region options on the account screen. */
export const COUNTRIES = ['India', 'United States', 'United Kingdom'];

const appUserSchema = new mongoose.Schema(
  {
    accountId: { type: String, required: true, unique: true },
    fullName: { type: String, trim: true, maxlength: 80, default: '' },
    email: { type: String, trim: true, lowercase: true, maxlength: 254 },
    countryCode: { type: String, trim: true },
    mobile: { type: String, trim: true },
    country: { type: String, enum: [...COUNTRIES, ''], default: '' },
    passwordHash: { type: String, required: true },

    // Profile ("Set up your profile" / "Edit Profile")
    profileName: { type: String, trim: true, maxlength: 80, default: '' },
    avatar: { type: String, enum: [...PROFILE_AVATARS, ''], default: '' },
    profileType: { type: String, default: 'Personal' },
    dateOfBirth: { type: String, default: '' },
    profileCompleted: { type: Boolean, default: false },

    status: { type: String, enum: ['active', 'blocked'], default: 'active' },
    lastLoginAt: { type: Date, default: null },
    passwordChangedAt: { type: Date, default: null },

    // Activity, as in the reference backend (throttled updates from the auth guard).
    lastActiveAt: { type: Date, default: null },
    loginCount: { type: Number, default: 0 },
    // Firebase Cloud Messaging device token for push notifications.
    fcmToken: { type: String, default: '' },

    // Playback, notification, language and parental-control settings from My Space. Stored as one
    // object; missing keys take the defaults in services/preferencesService.js.
    preferences: { type: mongoose.Schema.Types.Mixed, default: undefined },
  },
  {
    collection: 'app_users',
    timestamps: true,
  }
);

// One account per email and per mobile number; accounts without that field are ignored.
appUserSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } });
appUserSchema.index(
  { countryCode: 1, mobile: 1 },
  { unique: true, partialFilterExpression: { mobile: { $type: 'string' } } }
);

export const AppUser = mongoose.models.AppUser || mongoose.model('AppUser', appUserSchema);
