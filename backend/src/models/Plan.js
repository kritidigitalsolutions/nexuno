import mongoose from 'mongoose';
import { MAX_PROFILES } from './AppUser.js';

export const PLAN_CYCLES = ['monthly', 'yearly'];
export const VIDEO_QUALITIES = ['360p', '480p', '720p', '1080p', '4K'];
export const CYCLE_DAYS = { monthly: 30, yearly: 365 };
export const PLAN_ICONS = ['', 'star', 'film', 'layers', 'member'];

/** Subscription plan shown on "Subscription & Plans". */
const planSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true, maxlength: 60 },
    description: { type: String, trim: true, default: '' },
    price: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR', uppercase: true, trim: true },
    cycle: { type: String, enum: PLAN_CYCLES, default: 'monthly' },
    durationDays: { type: Number, required: true, min: 1 },
    videoQuality: { type: String, enum: VIDEO_QUALITIES, default: '1080p' },
    screens: { type: Number, min: 1, default: 1 },
    devices: { type: Number, min: 1, default: 1 },
    downloads: { type: Boolean, default: false },
    kidsProfiles: { type: Boolean, default: false },
    // Profiles an account can have on this plan; null = the app's maximum.
    maxProfiles: { type: Number, min: 1, max: MAX_PROFILES, default: null },
    features: [{ type: String, trim: true }],
    isActive: { type: Boolean, default: true, index: true },
    isRecommended: { type: Boolean, default: false },
    icon: { type: String, enum: PLAN_ICONS, default: '' },
    accentColor: { type: String, default: '', match: /^(#[0-9a-f]{6})?$/ },
    sortOrder: { type: Number, default: 0 },
  },
  { collection: 'plans', timestamps: true }
);

planSchema.index({ isActive: 1, sortOrder: 1 });

export const Plan = mongoose.models.Plan || mongoose.model('Plan', planSchema);
