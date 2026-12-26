import mongoose from 'mongoose';

export const AD_PLATFORMS = { android: 'Android', ios: 'iOS' };
export const AD_FORMATS = { banner: 'Banner', interstitial: 'Interstitial', rewarded: 'Rewarded', native: 'Native', app_open: 'App open' };
export const AD_PLACEMENTS = { home: 'Home', title: 'Title details', player: 'Player', search: 'Search', downloads: 'Downloads', other: 'Other' };

/** A Google AdMob ad unit the app may show (GET /api/app/ads). */
const adUnitSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    platform: { type: String, enum: Object.keys(AD_PLATFORMS), required: true },
    format: { type: String, enum: Object.keys(AD_FORMATS), required: true },
    placement: { type: String, enum: Object.keys(AD_PLACEMENTS), default: 'other' },
    unitId: { type: String, trim: true, default: '' },
    isActive: { type: Boolean, default: false },
  },
  { collection: 'ad_units', timestamps: true }
);

adUnitSchema.index({ isActive: 1, platform: 1 });

export const AdUnit = mongoose.models.AdUnit || mongoose.model('AdUnit', adUnitSchema);
