import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildApp } from '../src/app.js';
import { Faq } from '../src/models/Faq.js';
import { SupportTicket } from '../src/models/SupportTicket.js';
import { TermsAndConditions } from '../src/models/TermsAndConditions.js';
import { seedAppSupportData } from '../src/seeds/seed.js';
import { DEFAULT_FAQS, DEFAULT_TERMS_AND_CONDITIONS } from '../src/seeds/seedData.js';
import { createAppSupportService } from '../src/services/appSupportService.js';
import { createLocalSupportStore } from '../src/storage/localSupportStore.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const postmanPath = path.resolve(__dirname, '../../doc/postman.json');

function createInMemoryModels(initialTerms = DEFAULT_TERMS_AND_CONDITIONS, initialFaqs = DEFAULT_FAQS) {
  let termsStore = initialTerms ? { ...initialTerms, updatedAt: new Date('2026-12-01T00:00:00.000Z') } : null;
  let faqStore = initialFaqs.map((faq, idx) => ({
    ...faq,
    _id: `faq-${idx + 1}`,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
  }));
  const ticketStore = [];

  return {
    TermsModel: {
      findOne({ key, state }) {
        const match =
          termsStore &&
          termsStore.key === key &&
          (!state || termsStore.state === state)
            ? termsStore
            : null;
        return { lean: async () => match };
      },
      create: async payload => {
        termsStore = { ...payload, updatedAt: new Date() };
        return termsStore;
      },
      updateOne: async (_filter, { $set }) => {
        termsStore = { ...termsStore, ...$set, updatedAt: new Date() };
      },
    },
    FaqModel: {
      find(filter) {
        let rows = faqStore.filter(faq => {
          if (filter.state && faq.state !== filter.state) return false;
          if (filter.category && faq.category !== filter.category) return false;
          if (filter.$or) {
            return filter.$or.some(
              clause =>
                (clause.question instanceof RegExp && clause.question.test(faq.question)) ||
                (clause.answer instanceof RegExp && clause.answer.test(faq.answer))
            );
          }
          return true;
        });
        return {
          sort() {
            rows = [...rows].sort((a, b) => a.order - b.order);
            return this;
          },
          lean: async () => rows,
        };
      },
      findOne({ question }) {
        const match = faqStore.find(item => item.question === question) || null;
        return { lean: async () => match };
      },
      create: async payload => {
        const doc = { _id: `faq-${faqStore.length + 1}`, ...payload, createdAt: new Date(), updatedAt: new Date() };
        faqStore.push(doc);
        return doc;
      },
      updateOne: async ({ _id }, { $set }) => {
        const idx = faqStore.findIndex(item => item._id === _id);
        if (idx >= 0) faqStore[idx] = { ...faqStore[idx], ...$set };
      },
    },
    SupportTicketModel: {
      create: async payload => {
        const created = {
          _id: `ticket-${ticketStore.length + 1}`,
          ...payload,
          createdAt: new Date('2026-12-07T06:20:00.000Z'),
        };
        ticketStore.push(created);
        return created;
      },
    },
    ticketStore,
  };
}

test('Mongoose schemas validate Terms & Conditions, FAQ, and SupportTicket cleanly', () => {
  const terms = new TermsAndConditions(DEFAULT_TERMS_AND_CONDITIONS);
  assert.equal(terms.validateSync(), undefined);

  const emptyPublishedTerms = new TermsAndConditions({
    title: 'Terms & Conditions',
    contactEmail: 'support@bhiyuuniversum.com',
    state: 'Published',
  });
  assert.ok(emptyPublishedTerms.validateSync()?.errors.body);

  for (const item of DEFAULT_FAQS) {
    assert.equal(new Faq(item).validateSync(), undefined);
  }

  const validTicket = new SupportTicket({
    subject: 'Playback stops',
    email: 'user@example.com',
    type: 'Playback Problem',
    message: 'Video stops after 2 minutes.',
  });
  assert.equal(validTicket.validateSync(), undefined);

  const badEmailTicket = new SupportTicket({
    subject: 'Playback stops',
    email: 'not-an-email',
    message: 'Help',
  });
  assert.ok(badEmailTicket.validateSync()?.errors.email);
});

test('seedAppSupportData seeds Terms & Conditions and 6 FAQs idempotently', async () => {
  const models = createInMemoryModels(null, []);

  const first = await seedAppSupportData(models);
  assert.deepEqual(first, { termsSeeded: true, faqsCreated: 6, faqsUpdated: 0 });

  const second = await seedAppSupportData(models);
  assert.deepEqual(second, { termsSeeded: false, faqsCreated: 0, faqsUpdated: 0 });
});

test('GET /api/app/terms-and-conditions returns Terms & Conditions matching the app screen', async t => {
  const models = createInMemoryModels();
  const app = await buildApp({ appSupportService: createAppSupportService(models) });
  t.after(() => app.close());

  const res = await app.inject({ method: 'GET', url: '/api/app/terms-and-conditions' });
  assert.equal(res.statusCode, 200);
  const payload = res.json();
  assert.equal(payload.success, true);
  assert.equal(payload.data.title, 'Terms & Conditions');
  assert.equal(payload.data.items.length, 8);
  assert.equal(payload.data.items[0].title, 'Account');
  assert.equal(payload.data.contactEmail, 'support@bhiyuuniversum.com');

  const draftModels = createInMemoryModels({ ...DEFAULT_TERMS_AND_CONDITIONS, state: 'Draft' });
  const draftApp = await buildApp({ appSupportService: createAppSupportService(draftModels) });
  t.after(() => draftApp.close());

  const missingRes = await draftApp.inject({ method: 'GET', url: '/api/app/terms-and-conditions' });
  assert.equal(missingRes.statusCode, 404);
  assert.equal(missingRes.json().code, 'TERMS_NOT_FOUND');
});

test('GET /api/app/faqs lists published FAQs and supports search and category filters', async t => {
  const faqsWithDraft = [
    ...DEFAULT_FAQS,
    {
      order: 7,
      question: 'Internal draft question?',
      answer: 'Not published yet.',
      category: 'Other',
      state: 'Draft',
    },
  ];
  const models = createInMemoryModels(DEFAULT_TERMS_AND_CONDITIONS, faqsWithDraft);
  const app = await buildApp({ appSupportService: createAppSupportService(models) });
  t.after(() => app.close());

  const allRes = await app.inject({ method: 'GET', url: '/api/app/faqs' });
  assert.equal(allRes.statusCode, 200);
  assert.equal(allRes.json().total, 6);

  const searchRes = await app.inject({ method: 'GET', url: '/api/app/faqs?search=password' });
  assert.equal(searchRes.statusCode, 200);
  assert.equal(searchRes.json().total, 1);
  assert.equal(searchRes.json().data[0].question, 'Do I need a password to log in?');

  const catRes = await app.inject({
    method: 'GET',
    url: '/api/app/faqs?category=Account%20%26%20Login',
  });
  assert.equal(catRes.statusCode, 200);
  assert.equal(catRes.json().total, 2);
});

test('GET and POST /api/app/help-support serve Help & Support screen data and create tickets', async t => {
  const models = createInMemoryModels();
  const app = await buildApp({ appSupportService: createAppSupportService(models) });
  t.after(() => app.close());

  const getRes = await app.inject({ method: 'GET', url: '/api/app/help-support' });
  assert.equal(getRes.statusCode, 200);
  const getJson = getRes.json();
  assert.equal(getJson.data.heading, 'How can we help you?');
  assert.equal(getJson.data.actionLabel, 'Contact Support');
  assert.equal(getJson.data.faqs.length, 6);

  const postRes = await app.inject({
    method: 'POST',
    url: '/api/app/help-support',
    payload: {
      subject: 'Playback stops midway',
      email: 'Viewer@Example.com',
      type: 'Playback Problem',
      message: 'Video pauses on mobile.',
    },
  });
  assert.equal(postRes.statusCode, 201);
  const postJson = postRes.json();
  assert.equal(postJson.success, true);
  assert.equal(postJson.data.email, 'viewer@example.com');
  assert.equal(postJson.data.state, 'Open');
  assert.equal(models.ticketStore.length, 1);

  const badPostRes = await app.inject({
    method: 'POST',
    url: '/api/app/help-support',
    payload: { subject: 'Help', email: 'invalid-email', message: 'Test' },
  });
  assert.equal(badPostRes.statusCode, 400);
  assert.equal(badPostRes.json().code, 'VALIDATION_ERROR');
});

test('doc/postman.json is valid and every request succeeds against the app', async t => {
  const collection = JSON.parse(readFileSync(postmanPath, 'utf8'));
  assert.equal(collection.info.schema, 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json');
  // Auth folders are replayed in auth.test.js; Avatars, Banners and Push (need MongoDB) in their own tests.
  const supportFolders = collection.item.filter(folder => !/Auth|Avatars|Banners|Push/.test(folder.name));
  assert.equal(supportFolders.length, 4);

  const models = createInMemoryModels();
  const app = await buildApp({ appSupportService: createAppSupportService(models) });
  t.after(() => app.close());

  let requestCount = 0;
  for (const folder of supportFolders) {
    for (const entry of folder.item) {
      requestCount += 1;
      for (const example of entry.response || []) {
        assert.doesNotThrow(() => JSON.parse(example.body), `Invalid JSON in example ${example.name}`);
      }
      const url = entry.request.url.raw.replace('{{baseUrl}}', '/api');
      const payload = entry.request.body?.raw ? JSON.parse(entry.request.body.raw) : undefined;
      const res = await app.inject({
        method: entry.request.method,
        url,
        payload,
      });
      assert.ok([200, 201].includes(res.statusCode), `Unexpected status ${res.statusCode} for ${entry.name}`);
    }
  }
  assert.equal(requestCount, 7);
});

test('createLocalSupportStore seeds, persists tickets to disk, and serves health/app routes', async t => {
  const tempDir = mkdtempSync(path.join(tmpdir(), 'bhiyu-local-store-'));
  t.after(() => rmSync(tempDir, { recursive: true, force: true }));

  const dataFile = path.join(tempDir, 'app-support.json');
  const store = createLocalSupportStore(dataFile);
  const seeded = await seedAppSupportData(store);
  assert.deepEqual(seeded, { termsSeeded: true, faqsCreated: 6, faqsUpdated: 0 });

  const app = await buildApp({
    appSupportService: createAppSupportService(store),
    getDbStatus: () => 'local-file',
  });
  t.after(() => app.close());

  const healthRes = await app.inject({ method: 'GET', url: '/api/health' });
  assert.equal(healthRes.statusCode, 200);
  assert.equal(healthRes.json().database, 'local-file');

  const termsRes = await app.inject({ method: 'GET', url: '/api/app/terms-and-conditions' });
  assert.equal(termsRes.statusCode, 200);
  assert.equal(termsRes.json().data.items.length, 8);

  const postRes = await app.inject({
    method: 'POST',
    url: '/api/app/help-support',
    payload: {
      subject: 'App issue',
      email: 'tester@example.com',
      type: 'Other',
      message: 'Need help.',
    },
  });
  assert.equal(postRes.statusCode, 201);

  const persisted = JSON.parse(readFileSync(dataFile, 'utf8'));
  assert.equal(persisted.tickets.length, 1);
  assert.equal(persisted.tickets[0].email, 'tester@example.com');
});
