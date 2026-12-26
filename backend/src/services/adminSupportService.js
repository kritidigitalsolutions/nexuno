import { NotFoundError, ServiceUnavailableError, ValidationError } from '../errors/AppError.js';
import { AppUser } from '../models/AppUser.js';
import { Faq } from '../models/Faq.js';
import { SupportTicket } from '../models/SupportTicket.js';
import { isObjectId } from './subscriptionService.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const toIso = value => (value ? new Date(value).toISOString() : null);
const text = value => String(value ?? '').trim();

const formatFaq = row => ({
  id: String(row._id),
  name: row.question,
  answer: row.answer,
  type: row.category,
  order: row.order ?? 0,
  state: row.state,
  createdAt: toIso(row.createdAt),
  updatedAt: toIso(row.updatedAt),
});

const formatTicket = (row, viewer) => ({
  id: String(row._id),
  name: row.subject,
  email: row.email,
  type: row.type,
  message: row.message,
  reply: row.reply || '',
  repliedAt: toIso(row.repliedAt),
  state: row.state,
  viewer: viewer
    ? {
        id: String(viewer._id),
        name: viewer.fullName || viewer.profileName || '',
        mobile: viewer.mobile ? `${viewer.countryCode || ''} ${viewer.mobile}`.trim() : '',
        avatarUrl: viewer.avatarUrl || null,
      }
    : null,
  createdAt: toIso(row.createdAt),
  updatedAt: toIso(row.updatedAt),
});

/**
 * Studio Panel → Help & Support: the app's FAQs and the requests sent with Contact Support.
 * `mailer.sendMessage({ to, subject, text })` emails a reply; without one, replies are only saved.
 */
export function createAdminSupportService({ mailer = null, appInfoService = null, now = () => Date.now() } = {}) {
  async function load(Model, id, message, code) {
    const row = isObjectId(id) ? await Model.findById(id).lean() : null;
    if (!row) throw new NotFoundError(message, code);
    return row;
  }
  const loadFaq = id => load(Faq, id, 'This FAQ was not found.', 'FAQ_NOT_FOUND');
  const loadTicket = id => load(SupportTicket, id, 'This support request was not found.', 'TICKET_NOT_FOUND');

  function readFaq(body, existing) {
    const patch = {};
    if (body.name !== undefined || !existing) patch.question = text(body.name);
    if (body.answer !== undefined || !existing) patch.answer = text(body.answer);
    if (patch.question === '' || patch.answer === '') throw new ValidationError('Enter the question and the answer.');
    if (body.type !== undefined) patch.category = body.type;
    if (body.state !== undefined) patch.state = body.state;
    if (body.order !== undefined) patch.order = Number(body.order) || 0;
    return patch;
  }

  function readTicket(body, existing) {
    const patch = {};
    if (body.name !== undefined || !existing) patch.subject = text(body.name);
    if (body.message !== undefined || !existing) patch.message = text(body.message);
    if (body.email !== undefined || !existing) patch.email = text(body.email).toLowerCase();
    if (patch.subject === '' || patch.message === '') throw new ValidationError('Enter a subject and the request details.');
    if (patch.email !== undefined && !EMAIL_PATTERN.test(patch.email)) throw new ValidationError('Enter a valid email address.');
    if (body.type !== undefined) patch.type = body.type;
    if (body.state !== undefined) patch.state = body.state;
    if (body.reply !== undefined) patch.reply = text(body.reply);
    return patch;
  }

  async function viewersByEmail(emails) {
    const viewers = await AppUser.find({ email: { $in: emails } }, 'fullName profileName email countryCode mobile avatarUrl').lean();
    return new Map(viewers.map(viewer => [viewer.email, viewer]));
  }
  const present = async row => formatTicket(row, (await viewersByEmail([row.email])).get(row.email));

  async function emailReply(ticket) {
    if (!ticket.reply) throw new ValidationError('Write the reply before sending it.', 'REPLY_REQUIRED');
    if (!mailer) {
      throw new ServiceUnavailableError('Email is not set up on this server (EMAIL_USER / EMAIL_PASS). Save the reply without sending it.', 'EMAIL_NOT_CONFIGURED');
    }
    const company = appInfoService ? (await appInfoService.company()).name : 'Nexuno';
    try {
      await mailer.sendMessage({
        to: ticket.email,
        subject: `Re: ${ticket.subject}`,
        text: `${ticket.reply}\n\n— ${company} Support\n\n----\nYour message:\n${ticket.message}`,
      });
    } catch {
      throw new ServiceUnavailableError('The reply could not be emailed. Check the email settings and try again.', 'EMAIL_SEND_FAILED');
    }
  }

  return {
    emailConfigured: Boolean(mailer),

    async listFaqs() {
      return (await Faq.find().sort({ order: 1, createdAt: 1 }).lean()).map(formatFaq);
    },

    async createFaq(body) {
      const last = await Faq.findOne().sort({ order: -1 }).lean();
      return formatFaq((await Faq.create({ order: (last?.order ?? 0) + 1, ...readFaq(body, null) })).toObject());
    },

    async updateFaq(id, body) {
      const existing = await loadFaq(id);
      return formatFaq(await Faq.findByIdAndUpdate(existing._id, { $set: readFaq(body, existing) }, { new: true, runValidators: true }).lean());
    },

    async deleteFaq(id) {
      await Faq.deleteOne({ _id: (await loadFaq(id))._id });
    },

    async listTickets() {
      const rows = await SupportTicket.find().sort({ createdAt: -1 }).limit(1000).lean();
      const viewers = await viewersByEmail([...new Set(rows.map(row => row.email))]);
      return rows.map(row => formatTicket(row, viewers.get(row.email)));
    },

    async createTicket(body) {
      return present((await SupportTicket.create(readTicket(body, null))).toObject());
    },

    /** Saves the request. `sendReply: true` emails the reply first, and nothing is saved when that fails. */
    async updateTicket(id, { sendReply = false, ...body }) {
      const existing = await loadTicket(id);
      const patch = readTicket(body, existing);
      if (sendReply) {
        await emailReply({ ...existing, ...patch });
        patch.repliedAt = new Date(now());
      }
      return present(await SupportTicket.findByIdAndUpdate(existing._id, { $set: patch }, { new: true, runValidators: true }).lean());
    },

    async deleteTicket(id) {
      await SupportTicket.deleteOne({ _id: (await loadTicket(id))._id });
    },
  };
}
