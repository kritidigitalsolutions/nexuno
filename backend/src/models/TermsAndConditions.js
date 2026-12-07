import mongoose from 'mongoose';

const termItemSchema = new mongoose.Schema(
  {
    order: { type: Number, required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    text: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const termsAndConditionsSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: 'default',
      unique: true,
      trim: true,
    },
    title: {
      type: String,
      required: [true, 'Title is required.'],
      trim: true,
      maxlength: 160,
    },
    intro: {
      type: String,
      default: '',
      trim: true,
    },
    items: {
      type: [termItemSchema],
      default: [],
    },
    contactEmail: {
      type: String,
      required: [true, 'Contact email is required.'],
      trim: true,
      lowercase: true,
    },
    footer: {
      type: String,
      default: '',
      trim: true,
    },
    body: {
      type: String,
      default: '',
      trim: true,
      validate: {
        validator(value) {
          if (this.state !== 'Published') return true;
          return Boolean((value && value.trim()) || (Array.isArray(this.items) && this.items.length > 0));
        },
        message: 'Published Terms & Conditions must include body text or term items.',
      },
    },
    version: {
      type: String,
      default: '1.0',
      trim: true,
    },
    effectiveDate: {
      type: String,
      default: '',
      trim: true,
    },
    state: {
      type: String,
      enum: ['Draft', 'Published'],
      default: 'Draft',
      index: true,
    },
  },
  {
    collection: 'terms_and_conditions',
    timestamps: true,
  }
);

export const TermsAndConditions =
  mongoose.models.TermsAndConditions || mongoose.model('TermsAndConditions', termsAndConditionsSchema);
