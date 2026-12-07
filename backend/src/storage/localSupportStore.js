import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Faq } from '../models/Faq.js';
import { SupportTicket } from '../models/SupportTicket.js';
import { TermsAndConditions } from '../models/TermsAndConditions.js';

function throwIfInvalid(doc) {
  const error = doc.validateSync();
  if (error) throw error;
}

/**
 * Creates a file-backed dev store with the same Mongoose query surface used by appSupportService
 * and seedAppSupportData so the server runs in development even when MongoDB is not running.
 */
export function createLocalSupportStore(filePath) {
  const resolvedPath = path.resolve(filePath);
  let state = { terms: null, faqs: [], tickets: [] };

  if (existsSync(resolvedPath)) {
    try {
      const parsed = JSON.parse(readFileSync(resolvedPath, 'utf8'));
      state = {
        terms: parsed.terms || null,
        faqs: Array.isArray(parsed.faqs) ? parsed.faqs : [],
        tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
      };
    } catch {
      state = { terms: null, faqs: [], tickets: [] };
    }
  }

  function persist() {
    mkdirSync(path.dirname(resolvedPath), { recursive: true });
    writeFileSync(resolvedPath, JSON.stringify(state, null, 2), 'utf8');
  }

  return {
    filePath: resolvedPath,
    TermsModel: {
      findOne({ key, state: expectedState }) {
        const match =
          state.terms &&
          state.terms.key === key &&
          (!expectedState || state.terms.state === expectedState)
            ? state.terms
            : null;
        return { lean: async () => match };
      },
      async create(payload) {
        const model = new TermsAndConditions(payload);
        throwIfInvalid(model);
        const now = new Date().toISOString();
        state.terms = { ...model.toObject(), _id: String(model._id), createdAt: now, updatedAt: now };
        persist();
        return state.terms;
      },
      async updateOne(filter, { $set }) {
        if (state.terms && (!filter.key || state.terms.key === filter.key)) {
          const merged = { ...state.terms, ...$set, updatedAt: new Date().toISOString() };
          throwIfInvalid(new TermsAndConditions(merged));
          state.terms = merged;
          persist();
        }
      },
    },
    FaqModel: {
      find(filter = {}) {
        let rows = state.faqs.filter(item => {
          if (filter.state && item.state !== filter.state) return false;
          if (filter.category && item.category !== filter.category) return false;
          if (filter.$or) {
            return filter.$or.some(
              clause =>
                (clause.question instanceof RegExp && clause.question.test(item.question)) ||
                (clause.answer instanceof RegExp && clause.answer.test(item.answer))
            );
          }
          return true;
        });

        return {
          sort() {
            rows = [...rows].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
            return this;
          },
          lean: async () => rows,
        };
      },
      findOne({ question }) {
        const match = state.faqs.find(item => item.question === question) || null;
        return { lean: async () => match };
      },
      async create(payload) {
        const model = new Faq(payload);
        throwIfInvalid(model);
        const now = new Date().toISOString();
        const doc = { ...model.toObject(), _id: String(model._id), createdAt: now, updatedAt: now };
        state.faqs.push(doc);
        persist();
        return doc;
      },
      async updateOne({ _id }, { $set }) {
        const idx = state.faqs.findIndex(item => item._id === _id);
        if (idx >= 0) {
          const merged = { ...state.faqs[idx], ...$set, updatedAt: new Date().toISOString() };
          throwIfInvalid(new Faq(merged));
          state.faqs[idx] = merged;
          persist();
        }
      },
    },
    SupportTicketModel: {
      async create(payload) {
        const model = new SupportTicket(payload);
        throwIfInvalid(model);
        const now = new Date().toISOString();
        const doc = {
          ...model.toObject(),
          _id: randomUUID(),
          createdAt: now,
          updatedAt: now,
        };
        state.tickets.push(doc);
        persist();
        return doc;
      },
    },
  };
}
