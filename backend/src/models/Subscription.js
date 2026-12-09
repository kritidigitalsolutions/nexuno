import mongoose from 'mongoose';

export const SUBSCRIPTION_STATUSES = ['pending', 'active', 'cancelled', 'expired', 'failed'];
export const PAYMENT_METHODS = ['upi', 'card', 'netbanking', 'manual'];
export const PAYMENT_GATEWAYS = ['razorpay', 'manual', 'dev'];

/**
 * A plan purchase. It is also the billing record behind "Billing & Transactions", as in the
 * reference backend (one document per payment).
 */
const subscriptionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'AppUser', required: true, index: true },
    plan: { type: mongoose.Schema.Types.ObjectId, ref: 'Plan', required: true },
    planName: { type: String, required: true },
    planCycle: { type: String, required: true },
    status: { type: String, enum: SUBSCRIPTION_STATUSES, default: 'pending', index: true },

    amount: { type: Number, required: true, min: 0 },
    taxAmount: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR', uppercase: true, trim: true },

    paymentMethod: { type: String, enum: PAYMENT_METHODS, default: 'upi' },
    paymentGateway: { type: String, enum: PAYMENT_GATEWAYS, default: 'razorpay' },
    upiId: { type: String, trim: true, default: '' },
    gatewayOrderId: { type: String, trim: true, default: null },
    paymentId: { type: String, trim: true },
    invoiceNumber: { type: String, trim: true },
    paidAt: { type: Date, default: null },

    startDate: { type: Date, default: null, index: true },
    endDate: { type: Date, default: null, index: true },
    cancelledAt: { type: Date, default: null },
    grantedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminUser', default: null },
  },
  { collection: 'subscriptions', timestamps: true }
);

subscriptionSchema.index({ paymentId: 1 }, { unique: true, partialFilterExpression: { paymentId: { $type: 'string' } } });
subscriptionSchema.index(
  { invoiceNumber: 1 },
  { unique: true, partialFilterExpression: { invoiceNumber: { $type: 'string' } } }
);
subscriptionSchema.index({ gatewayOrderId: 1 }, { partialFilterExpression: { gatewayOrderId: { $type: 'string' } } });
subscriptionSchema.index({ user: 1, status: 1, endDate: -1 });
subscriptionSchema.index({ status: 1, endDate: 1 });
subscriptionSchema.index({ createdAt: -1 });

export const Subscription = mongoose.models.Subscription || mongoose.model('Subscription', subscriptionSchema);
