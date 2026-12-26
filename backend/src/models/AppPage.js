import mongoose from 'mongoose';

export const PAGE_GROUPS = ['info', 'legal'];

/**
 * A text page of the app, written in the Studio Panel: `info` under Company Info, `legal` under
 * Legal Policies. Terms & Conditions are kept in TermsAndConditions.js, because the app shows them
 * as separate sections.
 */
const appPageSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, trim: true, maxlength: 80 },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    group: { type: String, enum: PAGE_GROUPS, default: 'info' },
    body: { type: String, default: '', maxlength: 60000 },
    state: { type: String, enum: ['Draft', 'Published'], default: 'Draft' },
    order: { type: Number, default: 0 },
  },
  { collection: 'app_pages', timestamps: true }
);

appPageSchema.index({ state: 1, group: 1, order: 1 });

export const AppPage = mongoose.models.AppPage || mongoose.model('AppPage', appPageSchema);
