import { FAQ_CATEGORIES, Faq } from '../models/Faq.js';
import { SupportTicket } from '../models/SupportTicket.js';
import { TermsAndConditions } from '../models/TermsAndConditions.js';
import { HELP_SUPPORT_CONFIG } from '../seeds/seedData.js';
import { NotFoundError, ValidationError } from '../errors/AppError.js';

const VALID_FAQ_CATEGORIES = new Set(FAQ_CATEGORIES);

function formatTerms(doc) {
  const items = Array.isArray(doc.items)
    ? [...doc.items]
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map(item => ({
          order: item.order,
          title: item.title,
          text: item.text,
        }))
    : [];

  return {
    title: doc.title,
    intro: doc.intro || '',
    items,
    contactEmail: doc.contactEmail,
    footer: doc.footer || '',
    body: doc.body || '',
    version: doc.version || '1.0',
    effectiveDate: doc.effectiveDate || '',
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
  };
}

function formatFaq(doc) {
  return {
    id: String(doc._id),
    order: doc.order ?? 0,
    question: doc.question,
    answer: doc.answer,
    category: doc.category,
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
  };
}

function formatTicket(doc) {
  return {
    id: String(doc._id),
    subject: doc.subject,
    email: doc.email,
    type: doc.type,
    message: doc.message,
    state: doc.state,
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
  };
}

/**
 * Escapes regex metacharacters in user-supplied search strings.
 */
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Application service for Terms & Conditions, FAQs, and Help & Support.
 */
export function createAppSupportService({
  TermsModel = TermsAndConditions,
  FaqModel = Faq,
  SupportTicketModel = SupportTicket,
} = {}, { supportEmail = async () => HELP_SUPPORT_CONFIG.supportEmail } = {}) {
  return {
    /**
     * Fetches the published Terms & Conditions for the app.
     */
    async getTermsAndConditions() {
      const doc = await TermsModel.findOne({ key: 'default', state: 'Published' }).lean();
      if (!doc) {
        throw new NotFoundError('Terms & Conditions are not published yet.', 'TERMS_NOT_FOUND');
      }
      return formatTerms(doc);
    },

    /**
     * Lists published FAQs ordered by display order, with optional category/search filter.
     */
    async listFaqs({ category, search } = {}) {
      const filter = { state: 'Published' };

      if (category) {
        if (!VALID_FAQ_CATEGORIES.has(category)) {
          throw new ValidationError(
            `Invalid FAQ category "${category}". Allowed values: ${FAQ_CATEGORIES.join(', ')}.`
          );
        }
        filter.category = category;
      }

      const trimmedSearch = search ? String(search).trim() : '';
      if (trimmedSearch) {
        const regex = new RegExp(escapeRegex(trimmedSearch), 'i');
        filter.$or = [{ question: regex }, { answer: regex }];
      }

      const rows = await FaqModel.find(filter).sort({ order: 1, createdAt: 1 }).lean();
      return rows.map(formatFaq);
    },

    /**
     * Returns the full Help & Support screen payload (banner, contact info, issue types, and FAQs).
     */
    async getHelpAndSupport({ category, search } = {}) {
      const faqs = await this.listFaqs({ category, search });
      return {
        heading: HELP_SUPPORT_CONFIG.heading,
        subtitle: HELP_SUPPORT_CONFIG.subtitle,
        actionLabel: HELP_SUPPORT_CONFIG.actionLabel,
        supportEmail: await supportEmail(),
        issueTypes: FAQ_CATEGORIES,
        faqs,
      };
    },

    /**
     * Creates a support request submitted from the Help & Support "Contact Support" flow.
     */
    async createSupportTicket({ subject, email, type = 'Other', message }) {
      const cleanSubject = String(subject || '').trim();
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanMessage = String(message || '').trim();

      if (!cleanSubject || !cleanEmail || !cleanMessage) {
        throw new ValidationError('Subject, email, and message are required.');
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        throw new ValidationError('Please enter a valid email address.');
      }
      if (!VALID_FAQ_CATEGORIES.has(type)) {
        throw new ValidationError(
          `Invalid issue type "${type}". Allowed values: ${FAQ_CATEGORIES.join(', ')}.`
        );
      }

      const created = await SupportTicketModel.create({
        subject: cleanSubject,
        email: cleanEmail,
        type,
        message: cleanMessage,
        state: 'Open',
      });

      return formatTicket(created.toObject ? created.toObject() : created);
    },
  };
}
