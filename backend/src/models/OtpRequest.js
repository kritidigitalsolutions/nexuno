import mongoose from 'mongoose';

/**
 * One OTP for signup, login or a forgotten parental PIN. After a signup or login code is verified it
 * holds a short-lived verification token (hashed) that the register / login call uses.
 */
const otpRequestSchema = new mongoose.Schema(
  {
    requestId: { type: String, required: true, unique: true },
    purpose: { type: String, enum: ['signup', 'login', 'parental_pin'], required: true },
    destination: { type: String, required: true },
    countryCode: { type: String },
    mobile: { type: String },
    email: { type: String },
    fullName: { type: String, default: '' },
    otpHash: { type: String, required: true },
    // Deleted as soon as it is used (sign up, login or a resend); an unused code
    // is removed by MongoDB one hour after it expires.
    expiresAt: { type: Date, required: true, expires: 3600 },
    attempts: { type: Number, default: 0 },
    // Wrong tries on the codes sent before this one, and when the first of them was.
    earlierAttempts: { type: Number, default: 0 },
    failingSince: { type: Date, default: null },
    lastSentAt: { type: Date, required: true },
    verifiedAt: { type: Date, default: null },
    verificationTokenHash: { type: String, default: null, index: true },
    verificationExpiresAt: { type: Date, default: null },
    consumedAt: { type: Date, default: null },
  },
  {
    collection: 'otp_requests',
    timestamps: true,
  }
);

otpRequestSchema.index({ destination: 1, purpose: 1, createdAt: -1 });

export const OtpRequest = mongoose.models.OtpRequest || mongoose.model('OtpRequest', otpRequestSchema);
