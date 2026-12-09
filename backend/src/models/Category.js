import mongoose from 'mongoose';
import { slugify } from './slug.js';

/**
 * Home tabs and rows (Movies, Web Series, Originals, Comedy...). `curatedItems` pins titles to the
 * front of the row in a chosen order, as in the reference backend.
 */
const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true, maxlength: 60 },
    slug: { type: String, unique: true, index: true, trim: true },
    description: { type: String, trim: true, default: '' },
    priority: { type: Number, default: 1 },
    isActive: { type: Boolean, default: true },
    curatedItems: [
      {
        _id: false,
        contentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Content', required: true },
        position: { type: Number, default: 0 },
      },
    ],
  },
  { collection: 'categories', timestamps: true }
);

categorySchema.pre('validate', function setSlug() {
  if (!this.slug && this.name) this.slug = slugify(this.name);
});

categorySchema.index({ isActive: 1, priority: 1 });

export const Category = mongoose.models.Category || mongoose.model('Category', categorySchema);
