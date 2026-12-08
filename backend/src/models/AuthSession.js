import mongoose from 'mongoose';

const authSessionSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    subjectType: { type: String, enum: ['admin', 'user'], required: true },
    subjectId: { type: String, required: true, index: true },
    // MongoDB removes the session as soon as it expires.
    expiresAt: { type: Date, required: true, expires: 0 },
    userAgent: { type: String, default: '' },
  },
  {
    collection: 'auth_sessions',
    timestamps: true,
  }
);

export const AuthSession = mongoose.models.AuthSession || mongoose.model('AuthSession', authSessionSchema);
