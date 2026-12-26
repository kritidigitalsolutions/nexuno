import mongoose from 'mongoose';
import { FAQ_CATEGORIES } from './Faq.js';

const supportTicketSchema = new mongoose.Schema(
  {
    subject: {
      type: String,
      required: [true, 'Subject is required.'],
      trim: true,
      maxlength: 160,
    },
    email: {
      type: String,
      required: [true, 'Email is required.'],
      trim: true,
      lowercase: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email address.'],
    },
    type: {
      type: String,
      enum: FAQ_CATEGORIES,
      default: 'Other',
    },
    message: {
      type: String,
      required: [true, 'Message is required.'],
      trim: true,
      maxlength: 5000,
    },
    reply: {
      type: String,
      default: '',
      trim: true,
    },
    // When the reply was last emailed to the user from the Studio Panel.
    repliedAt: { type: Date, default: null },
    state: {
      type: String,
      enum: ['Open', 'In progress', 'Resolved'],
      default: 'Open',
      index: true,
    },
  },
  {
    collection: 'support_tickets',
    timestamps: true,
  }
);

export const SupportTicket =
  mongoose.models.SupportTicket || mongoose.model('SupportTicket', supportTicketSchema);
