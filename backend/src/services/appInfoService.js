import { ConflictError, NotFoundError, ValidationError } from '../errors/AppError.js';
import { readConfig, saveConfig } from '../models/AppConfig.js';
import { AppPage, PAGE_GROUPS } from '../models/AppPage.js';
import { slugify } from '../models/slug.js';
import { TermsAndConditions } from '../models/TermsAndConditions.js';
import { DEFAULT_COMPANY, termsBody } from '../seeds/seedData.js';
import { isObjectId } from './subscriptionService.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const COMPANY_LIMITS = { name: 120, legalName: 160, email: 254, phone: 40, website: 300, address: 600, summary: 2000 };
const COMPANY_KEY = 'company';
export const TERMS_ID = 'terms';

const toIso = value => (value ? new Date(value).toISOString() : null);
const text = value => String(value ?? '').trim();

function formatPage(page) {
  return {
    id: String(page._id),
    kind: 'page',
    slug: page.slug,
    name: page.title,
    group: page.group,
    body: page.body || '',
    state: page.state,
    order: page.order ?? 0,
    createdAt: toIso(page.createdAt),
    updatedAt: toIso(page.updatedAt),
  };
}

/** Terms & Conditions as one of the legal pages. It also has numbered sections, which the app shows. */
function formatTerms(terms) {
  return {
    id: TERMS_ID,
    kind: 'terms',
    slug: TERMS_ID,
    name: terms.title,
    group: 'legal',
    body: terms.body || '',
    state: terms.state,
    order: -1,
    intro: terms.intro || '',
    items: [...(terms.items || [])].sort((a, b) => a.order - b.order).map(({ title, text: body }) => ({ title, text: body })),
    footer: terms.footer || '',
    contactEmail: terms.contactEmail || '',
    version: terms.version || '',
    effectiveDate: terms.effectiveDate || '',
    createdAt: toIso(terms.createdAt),
    updatedAt: toIso(terms.updatedAt),
  };
}

const forApp = ({ slug, name, group, updatedAt }) => ({ slug, title: name, group, updatedAt });

/**
 * Company profile and text pages (About, policies, Terms & Conditions): edited in the Studio Panel
 * (Company Info, Legal Policies) and read by the app.
 */
export function createAppInfoService() {
  /** The app always has this page: before it is saved for the first time it is an empty draft. */
  const findTerms = async () => (await TermsAndConditions.findOne({ key: 'default' }).lean()) ?? { title: 'Terms & Conditions', items: [], state: 'Draft' };

  async function findPage(id) {
    const page = isObjectId(id) ? await AppPage.findById(id).lean() : null;
    if (!page) throw new NotFoundError('This page was not found.', 'PAGE_NOT_FOUND');
    return page;
  }

  async function readPage(body, existing) {
    const patch = {};
    if (body.name !== undefined || !existing) {
      patch.title = text(body.name);
      if (!patch.title) throw new ValidationError('Enter a page title.');
    }
    if (body.body !== undefined) patch.body = text(body.body);
    if (body.group !== undefined) {
      if (!PAGE_GROUPS.includes(body.group)) throw new ValidationError(`group must be one of: ${PAGE_GROUPS.join(', ')}.`);
      patch.group = body.group;
    }
    if (body.order !== undefined) patch.order = Number(body.order) || 0;
    if (body.state !== undefined) patch.state = body.state;
    // The address stays the same when the title changes, so links in the app keep working.
    if (!existing || body.slug) {
      patch.slug = slugify(body.slug || patch.title);
      if (!patch.slug) throw new ValidationError('Use letters or numbers in the page title.');
      if (patch.slug === TERMS_ID || (await AppPage.exists({ slug: patch.slug, _id: { $ne: existing?._id } }))) {
        throw new ConflictError('A page with this name already exists.', 'PAGE_EXISTS');
      }
    }
    if ((patch.state ?? existing?.state) === 'Published' && !(patch.body ?? existing?.body)) {
      throw new ValidationError('Add the page text before publishing.', 'PAGE_EMPTY');
    }
    return patch;
  }

  async function saveTerms(body) {
    const existing = await findTerms();
    const next = {
      title: body.name !== undefined ? text(body.name) : existing.title,
      intro: body.intro !== undefined ? text(body.intro) : existing.intro || '',
      items: (body.items ?? existing.items).map((item, index) => ({ order: index + 1, title: text(item.title), text: text(item.text) })),
      footer: body.footer !== undefined ? text(body.footer) : existing.footer || '',
      contactEmail: body.contactEmail !== undefined ? text(body.contactEmail).toLowerCase() : existing.contactEmail,
      version: body.version !== undefined ? text(body.version) : existing.version,
      effectiveDate: body.effectiveDate !== undefined ? text(body.effectiveDate) : existing.effectiveDate,
      state: body.state ?? existing.state,
    };
    if (!next.title) throw new ValidationError('Enter a title.');
    if (next.items.some(item => !item.title || !item.text)) throw new ValidationError('Each section needs a title and text.');
    if (!EMAIL_PATTERN.test(next.contactEmail || '')) throw new ValidationError('Enter a valid contact email.');
    if (next.state === 'Published' && !next.items.length) throw new ValidationError('Add at least one section before publishing.', 'PAGE_EMPTY');
    next.body = termsBody(next);
    return formatTerms(
      await TermsAndConditions.findOneAndUpdate({ key: 'default' }, { $set: next }, { upsert: true, new: true }).lean()
    );
  }

  return {
    async company() {
      return { ...DEFAULT_COMPANY, ...(await readConfig(COMPANY_KEY)) };
    },

    async saveCompany(body) {
      const patch = {};
      for (const [field, limit] of Object.entries(COMPANY_LIMITS)) {
        if (body[field] === undefined) continue;
        patch[field] = text(body[field]);
        if (patch[field].length > limit) throw new ValidationError(`Keep ${field} under ${limit} characters.`);
      }
      const merged = { ...(await this.company()), ...patch };
      if (!merged.name || !merged.legalName) throw new ValidationError('Enter the display name and the legal company name.');
      if (!EMAIL_PATTERN.test(merged.email)) throw new ValidationError('Enter a valid support email.');
      if (merged.website && !/^https?:\/\/\S+$/i.test(merged.website)) throw new ValidationError('The website must start with https://.');
      await saveConfig(COMPANY_KEY, merged);
      return this.company();
    },

    /** Studio Panel: every page, drafts included. */
    async listPages() {
      const [terms, pages] = await Promise.all([findTerms(), AppPage.find().sort({ order: 1, createdAt: 1 }).lean()]);
      return [formatTerms(terms), ...pages.map(formatPage)];
    },

    async createPage(body) {
      return formatPage((await AppPage.create(await readPage(body, null))).toObject());
    },

    async updatePage(id, body) {
      if (id === TERMS_ID) return saveTerms(body);
      const existing = await findPage(id);
      return formatPage(await AppPage.findByIdAndUpdate(existing._id, { $set: await readPage(body, existing) }, { new: true, runValidators: true }).lean());
    },

    async deletePage(id) {
      if (id === TERMS_ID) {
        throw new ValidationError('The app needs its Terms & Conditions page. Hide it instead of deleting it.', 'TERMS_REQUIRED');
      }
      await AppPage.deleteOne({ _id: (await findPage(id))._id });
    },

    /** App: published pages without their text. */
    async publishedPages({ group } = {}) {
      return (await this.listPages()).filter(page => page.state === 'Published' && (!group || page.group === group)).map(forApp);
    },

    async publishedPage(slug) {
      const page = (await this.listPages()).find(item => item.slug === slug && item.state === 'Published');
      if (!page) throw new NotFoundError('This page is not published.', 'PAGE_NOT_FOUND');
      return { ...forApp(page), body: page.body };
    },
  };
}
