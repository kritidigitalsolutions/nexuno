import mongoose from 'mongoose';

/** Profile types offered on the "Set up your profile" screen. */
export const PROFILE_TYPES = ['Personal', 'Kids'];

/** Avatar choices on the "Set up your profile" screen, in display order. */
export const PROFILE_AVATARS = [
  { id: 'avatar-1', label: 'Tiger' },
  { id: 'avatar-2', label: 'Friend' },
  { id: 'avatar-3', label: 'Duck' },
  { id: 'avatar-4', label: 'Hacker' },
  { id: 'avatar-5', label: 'Reader' },
  { id: 'avatar-6', label: 'Dino' },
];

export const AUTH_PROVIDERS = ['mobile', 'email', 'google'];

const profileSchema = new mongoose.Schema(
  {
    profileId: { type: String, required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    avatar: { type: String, enum: PROFILE_AVATARS.map(item => item.id), required: true },
    type: { type: String, enum: PROFILE_TYPES, default: 'Personal' },
    isPrimary: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const appUserSchema = new mongoose.Schema(
  {
    accountId: { type: String, required: true, unique: true },
    fullName: { type: String, trim: true, maxlength: 80, default: '' },
    email: { type: String, trim: true, lowercase: true, maxlength: 254 },
    countryCode: { type: String, trim: true },
    mobile: { type: String, trim: true },
    googleId: { type: String },
    country: { type: String, trim: true, default: '' },
    emailVerified: { type: Boolean, default: false },
    mobileVerified: { type: Boolean, default: false },
    authProviders: { type: [String], enum: AUTH_PROVIDERS, default: [] },
    status: { type: String, enum: ['active', 'blocked'], default: 'active', index: true },
    profiles: { type: [profileSchema], default: [] },
    lastLoginAt: { type: Date, default: null },
  },
  {
    collection: 'app_users',
    timestamps: true,
  }
);

// Each identity can belong to only one account; documents without that identity are ignored.
appUserSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } });
appUserSchema.index(
  { countryCode: 1, mobile: 1 },
  { unique: true, partialFilterExpression: { mobile: { $type: 'string' } } }
);
appUserSchema.index({ googleId: 1 }, { unique: true, partialFilterExpression: { googleId: { $type: 'string' } } });

export const AppUser = mongoose.models.AppUser || mongoose.model('AppUser', appUserSchema);
