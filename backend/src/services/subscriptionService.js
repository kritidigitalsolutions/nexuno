import { createHmac, randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { safeEqual } from '../auth/crypto.js';
import { AppError, ConflictError, NotFoundError, ServiceUnavailableError, ValidationError } from '../errors/AppError.js';
import { Plan } from '../models/Plan.js';
import { PAYMENT_METHODS, Subscription } from '../models/Subscription.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const PAID_STATUSES = ['active', 'expired', 'cancelled'];
const RAZORPAY_ORDERS_URL = 'https://api.razorpay.com/v1/orders';

const toIso = value => (value ? new Date(value).toISOString() : null);
const money = value => Math.round(value * 100) / 100;
export const isObjectId = value => mongoose.isValidObjectId(value) && String(new mongoose.Types.ObjectId(value)) === String(value);

export function formatPlan(plan) {
  return {
    id: String(plan._id),
    name: plan.name,
    description: plan.description || '',
    price: plan.price,
    currency: plan.currency,
    cycle: plan.cycle,
    durationDays: plan.durationDays,
    videoQuality: plan.videoQuality,
    screens: plan.screens,
    devices: plan.devices,
    downloads: plan.downloads,
    kidsProfiles: plan.kidsProfiles,
    features: plan.features || [],
    isRecommended: Boolean(plan.isRecommended),
  };
}

export function formatSubscription(subscription) {
  return {
    id: String(subscription._id),
    planId: String(subscription.plan?._id ?? subscription.plan),
    planName: subscription.planName,
    planCycle: subscription.planCycle,
    status: subscription.status,
    amount: subscription.amount,
    taxAmount: subscription.taxAmount,
    totalAmount: subscription.totalAmount,
    currency: subscription.currency,
    paymentMethod: subscription.paymentMethod,
    startDate: toIso(subscription.startDate),
    endDate: toIso(subscription.endDate),
    nextBillingDate: subscription.status === 'active' ? toIso(subscription.endDate) : null,
  };
}

function formatTransaction(subscription) {
  return {
    id: String(subscription._id),
    invoiceNumber: subscription.invoiceNumber || null,
    planName: subscription.planName,
    planCycle: subscription.planCycle,
    amount: subscription.amount,
    taxAmount: subscription.taxAmount,
    totalAmount: subscription.totalAmount,
    currency: subscription.currency,
    paymentMethod: subscription.paymentMethod,
    status: subscription.status === 'failed' ? 'failed' : 'paid',
    paidAt: toIso(subscription.paidAt),
    createdAt: toIso(subscription.createdAt),
  };
}

const newInvoiceNumber = () => `BHY${Date.now().toString(36).toUpperCase()}${randomBytes(2).toString('hex').toUpperCase()}`;

/**
 * Plans, checkout and the active-subscription check (the reference backend's
 * protectSubscription + expireSubscriptionIfNeeded).
 *
 * Checkout uses Razorpay when RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are set: the app opens the
 * Razorpay checkout with the returned order, then sends the payment id and signature to verify.
 * Outside production, with PAYMENT_DEV_MODE on and no Razorpay keys, verify activates the plan
 * without a gateway so the flow can be tested.
 */
export function createSubscriptionService({
  taxPercent = 18,
  currency = 'INR',
  razorpay = {},
  paymentDevMode = false,
  fetchImpl = globalThis.fetch,
  now = () => Date.now(),
} = {}) {
  const razorpayEnabled = Boolean(razorpay.keyId && razorpay.keySecret);

  async function findActivePlan(planId) {
    const plan = isObjectId(planId) ? await Plan.findOne({ _id: planId, isActive: true }).lean() : null;
    if (!plan) throw new NotFoundError('This plan is not available. Choose another plan.', 'PLAN_NOT_FOUND');
    return plan;
  }

  /** Marks subscriptions past their end date as expired, then returns the live one (or null). */
  async function getActive(userId) {
    const at = new Date(now());
    await Subscription.updateMany({ user: userId, status: 'active', endDate: { $lte: at } }, { $set: { status: 'expired' } });
    return Subscription.findOne({ user: userId, status: 'active', endDate: { $gt: at } })
      .sort({ endDate: -1 })
      .populate('plan')
      .lean();
  }

  /** Activates a paid (or granted) subscription; any earlier active one is replaced. */
  async function activate(subscription, patch) {
    const start = new Date(now());
    const end = new Date(start.getTime() + subscription.durationDays * DAY_MS);
    const updated = await Subscription.findOneAndUpdate(
      { _id: subscription._id, status: 'pending' },
      {
        $set: {
          ...patch,
          status: 'active',
          startDate: start,
          endDate: end,
          paidAt: start,
          invoiceNumber: newInvoiceNumber(),
        },
      },
      { new: true }
    ).lean();
    if (!updated) throw new ConflictError('This payment was already processed.', 'PAYMENT_ALREADY_PROCESSED');
    await Subscription.updateMany(
      { user: updated.user, status: 'active', _id: { $ne: updated._id } },
      { $set: { status: 'cancelled', cancelledAt: start } }
    );
    return updated;
  }

  async function createRazorpayOrder(subscription) {
    const response = await fetchImpl(RAZORPAY_ORDERS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${razorpay.keyId}:${razorpay.keySecret}`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: Math.round(subscription.totalAmount * 100),
        currency: subscription.currency,
        receipt: String(subscription._id),
        notes: { userId: String(subscription.user), planId: String(subscription.plan) },
      }),
    }).catch(() => null);
    const order = response?.ok ? await response.json().catch(() => null) : null;
    if (!order?.id) {
      throw new ServiceUnavailableError('Could not start the payment. Try again.', 'PAYMENT_GATEWAY_ERROR');
    }
    return order;
  }

  return {
    getActive,
    formatPlan,

    async listPlans() {
      const plans = await Plan.find({ isActive: true }).sort({ sortOrder: 1, price: 1 }).lean();
      return plans.map(formatPlan);
    },

    /** "Subscription & Plans" → current plan card. */
    async current(userId) {
      const active = await getActive(userId);
      return {
        subscription: active ? formatSubscription(active) : null,
        plan: active?.plan ? formatPlan(active.plan) : null,
      };
    },

    /** Billing details shown before payment: plan amount, taxes and total payable. */
    async quote(planId) {
      const plan = await findActivePlan(planId);
      const taxAmount = money((plan.price * taxPercent) / 100);
      return {
        plan: formatPlan(plan),
        amount: plan.price,
        taxPercent,
        taxAmount,
        totalAmount: money(plan.price + taxAmount),
        currency: plan.currency || currency,
      };
    },

    /** "Continue to Payment". Creates a pending subscription and, with Razorpay, its order. */
    async checkout(userId, { planId, paymentMethod = 'upi', upiId = '' }) {
      if (!PAYMENT_METHODS.includes(paymentMethod) || paymentMethod === 'manual') {
        throw new ValidationError('Choose UPI, card or net banking.', 'INVALID_PAYMENT_METHOD');
      }
      if (!razorpayEnabled && !paymentDevMode) {
        throw new ServiceUnavailableError('Payments are not configured on this server.', 'PAYMENTS_NOT_CONFIGURED');
      }
      const quote = await this.quote(planId);
      const plan = quote.plan;
      const pending = await Subscription.create({
        user: userId,
        plan: plan.id,
        planName: plan.name,
        planCycle: plan.cycle,
        status: 'pending',
        amount: quote.amount,
        taxAmount: quote.taxAmount,
        totalAmount: quote.totalAmount,
        currency: quote.currency,
        paymentMethod,
        paymentGateway: razorpayEnabled ? 'razorpay' : 'dev',
        upiId: paymentMethod === 'upi' ? String(upiId || '').trim().slice(0, 100) : '',
      });
      const result = {
        subscriptionId: String(pending._id),
        amount: quote.amount,
        taxAmount: quote.taxAmount,
        totalAmount: quote.totalAmount,
        currency: quote.currency,
        gateway: razorpayEnabled ? 'razorpay' : 'dev',
        razorpay: null,
      };
      if (razorpayEnabled) {
        const order = await createRazorpayOrder(pending);
        await Subscription.updateOne({ _id: pending._id }, { $set: { gatewayOrderId: order.id } });
        result.razorpay = { keyId: razorpay.keyId, orderId: order.id, amount: order.amount, currency: order.currency };
      }
      return result;
    },

    /** Confirms the payment (Razorpay signature check) and activates the plan. */
    async verify(userId, { subscriptionId, razorpayOrderId, razorpayPaymentId, razorpaySignature }) {
      const pending = isObjectId(subscriptionId)
        ? await Subscription.findOne({ _id: subscriptionId, user: userId }).lean()
        : null;
      if (!pending) throw new NotFoundError('This payment was not found.', 'PAYMENT_NOT_FOUND');
      if (pending.status !== 'pending') {
        throw new ConflictError('This payment was already processed.', 'PAYMENT_ALREADY_PROCESSED');
      }
      const plan = await Plan.findById(pending.plan).lean();
      const durationDays = plan?.durationDays ?? 30;

      if (pending.paymentGateway === 'razorpay') {
        if (!razorpayEnabled) throw new ServiceUnavailableError('Payments are not configured on this server.', 'PAYMENTS_NOT_CONFIGURED');
        const expected = createHmac('sha256', razorpay.keySecret)
          .update(`${pending.gatewayOrderId}|${razorpayPaymentId}`)
          .digest('hex');
        if (razorpayOrderId !== pending.gatewayOrderId || !razorpayPaymentId || !safeEqual(expected, razorpaySignature || '')) {
          await Subscription.updateOne({ _id: pending._id, status: 'pending' }, { $set: { status: 'failed' } });
          throw new AppError('The payment could not be verified.', 402, 'PAYMENT_VERIFICATION_FAILED');
        }
        return formatSubscription(await activate({ ...pending, durationDays }, { paymentId: razorpayPaymentId }));
      }

      if (pending.paymentGateway === 'dev' && paymentDevMode) {
        return formatSubscription(
          await activate({ ...pending, durationDays }, { paymentId: `dev_${randomBytes(8).toString('hex')}` })
        );
      }
      throw new AppError('The payment could not be verified.', 402, 'PAYMENT_VERIFICATION_FAILED');
    },

    /** "Billing & Transactions": total paid and payment history. */
    async billing(userId) {
      // Plans granted from the Studio Panel were not paid for, so they are not listed.
      const rows = await Subscription.find({
        user: userId,
        status: { $in: [...PAID_STATUSES, 'failed'] },
        paymentGateway: { $ne: 'manual' },
      })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean();
      const paid = rows.filter(row => PAID_STATUSES.includes(row.status));
      return {
        totalPaid: money(paid.reduce((sum, row) => sum + (row.totalAmount || 0), 0)),
        currency,
        transactions: rows.map(formatTransaction),
      };
    },

    /** Studio Panel: give a user a plan without payment (replaces their current plan). */
    async grant(userId, planId, adminId) {
      const plan = await findActivePlan(planId);
      const pending = await Subscription.create({
        user: userId,
        plan: plan._id,
        planName: plan.name,
        planCycle: plan.cycle,
        status: 'pending',
        amount: 0,
        taxAmount: 0,
        totalAmount: 0,
        currency: plan.currency || currency,
        paymentMethod: 'manual',
        paymentGateway: 'manual',
        grantedBy: adminId,
      });
      return activate({ ...pending.toObject(), durationDays: plan.durationDays }, {});
    },
  };
}
