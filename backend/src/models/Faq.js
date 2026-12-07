import mongoose from 'mongoose';

export const FAQ_CATEGORIES = [
  'Subscription & Payments',
  'Playback Problem',
  'Account & Login',
  'Other',
];

const faqSchema = new mongoose.Schema(
  {
    question: {
      type: String,
      required: [true, 'FAQ question is required.'],
      trim: true,
      maxlength: 250,
    },
    answer: {
      type: String,
      required: [true, 'FAQ answer is required.'],
      trim: true,
    },
    category: {
      type: String,
      enum: FAQ_CATEGORIES,
      default: 'Other',
      index: true,
    },
    order: {
      type: Number,
      default: 0,
    },
    state: {
      type: String,
      enum: ['Draft', 'Published'],
      default: 'Published',
      index: true,
    },
  },
  {
    collection: 'faqs',
    timestamps: true,
  }
);

faqSchema.index({ state: 1, order: 1 });

export const Faq = mongoose.models.Faq || mongoose.model('Faq', faqSchema);
