import mongoose from 'mongoose';

const otpRequestSchema = new mongoose.Schema(
  {
    requestId: { type: String, required: true, unique: true },
    channel: { type: String, enum: ['mobile', 'email'], required: true },
    purpose: { type: String, enum: ['login', 'signup'], required: true },
    destination: { type: String, required: true, index: true },
    countryCode: { type: String },
    mobile: { type: String },
    email: { type: String },
    fullName: { type: String, default: '' },
    otpHash: { type: String, required: true },
    // MongoDB removes the request one hour after it expires.
    expiresAt: { type: Date, required: true, expires: 3600 },
    attempts: { type: Number, default: 0 },
    resendCount: { type: Number, default: 0 },
    lastSentAt: { type: Date, required: true },
    consumedAt: { type: Date, default: null },
  },
  {
    collection: 'otp_requests',
    timestamps: true,
  }
);

export const OtpRequest = mongoose.models.OtpRequest || mongoose.model('OtpRequest', otpRequestSchema);
