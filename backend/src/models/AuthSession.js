import mongoose from 'mongoose';

/**
 * A signed-in session. `tokenHash` is the access token (short-lived); app-user sessions also have a
 * refresh token (long-lived) that is rotated on every refresh. Only SHA-256 hashes are stored.
 */
const authSessionSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    subjectType: { type: String, enum: ['admin', 'user'], required: true },
    subjectId: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
    refreshTokenHash: { type: String },
    refreshExpiresAt: { type: Date, default: null },
    // MongoDB removes the session once neither token can be used any more.
    purgeAt: { type: Date, required: true, expires: 0 },
    userAgent: { type: String, default: '' },
    // App users: the profile selected on this device ("Who's watching?"); null = not chosen yet.
    profileId: { type: String, default: null },
  },
  {
    collection: 'auth_sessions',
    timestamps: true,
  }
);

authSessionSchema.index(
  { refreshTokenHash: 1 },
  { unique: true, partialFilterExpression: { refreshTokenHash: { $type: 'string' } } }
);

export const AuthSession = mongoose.models.AuthSession || mongoose.model('AuthSession', authSessionSchema);
