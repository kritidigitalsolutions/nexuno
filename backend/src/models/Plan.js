import mongoose from 'mongoose';

export const PLAN_CYCLES = ['monthly', 'yearly'];
export const VIDEO_QUALITIES = ['360p', '480p', '720p', '1080p', '4K'];
export const CYCLE_DAYS = { monthly: 30, yearly: 365 };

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
    features: [{ type: String, trim: true }],
    isActive: { type: Boolean, default: true, index: true },
    isRecommended: { type: Boolean, default: false },
    sortOrder: { type: Number, default: 0 },
  },
  { collection: 'plans', timestamps: true }
);

planSchema.index({ isActive: 1, sortOrder: 1 });

export const Plan = mongoose.models.Plan || mongoose.model('Plan', planSchema);
