import siteContent from './siteContent.json';
import { addSiteContent } from './siteContentUpgrade';

const key = 'bhiyu-admin-management-v1';
beforeEach(() => localStorage.removeItem(key));
afterEach(() => localStorage.removeItem(key));

// The data an older version of the panel kept in this browser.
const store = data => { localStorage.setItem(key, JSON.stringify(data)); return data; };
const readManagement = () => store(addSiteContent(JSON.parse(localStorage.getItem(key))));
const saveManagement = (name, value) => store({ ...readManagement(), [name]: value });

test('has the website content', () => {
  expect(siteContent.company.name).toBe('Nexuno');
  expect(siteContent.pages.map(page => page.id)).toEqual([
    'about', 'originals', 'legal', 'privacy', 'terms', 'refunds', 'copyright', 'intellectual-property', 'accessibility',
  ]);
  expect(siteContent.faqs.length).toBeGreaterThan(0);
});

test('older saved data gets the website content once and keeps edited records', () => {
  localStorage.setItem(key, JSON.stringify({
    company: { name: 'Bhiyu Universum', phone: '12345' },
    pages: [
      { id: 'privacy', name: 'Privacy Policy', state: 'Draft', body: '', updated: '' },
      { id: 'refunds', name: 'My refunds', state: 'Published', body: 'Edited copy', updated: '2026-12-01' },
    ],
    faqs: [
      { id: 'f3', name: 'How do I manage devices?', answer: 'Open My Space and review your account and membership settings.' },
      { id: 'own', name: 'Our own question', answer: 'Our own answer' },
    ],
  }));
  const data = readManagement();
  expect(data.company).toEqual({ name: 'Nexuno', phone: '12345' });
  expect(data.pages.find(page => page.id === 'privacy').body).toContain('Information we collect');
  expect(data.pages.find(page => page.id === 'refunds').body).toBe('Edited copy');
  expect(data.faqs.some(faq => faq.id === 'f3')).toBe(false);
  expect(data.faqs.some(faq => faq.id === 'own')).toBe(true);

  saveManagement('company', { ...data.company, name: 'Bhiyu Universum' });
  expect(readManagement().company.name).toBe('Bhiyu Universum');
  expect(readManagement().faqs).toHaveLength(siteContent.faqs.length + 1);
});

test('data saved after the first update still gets the new brand name', () => {
  localStorage.setItem(key, JSON.stringify({
    contentVersion: 1,
    company: { name: 'Bhiyu Universum' },
    categories: [
      { id: 'originals', order: 1, description: 'Bhiyu original titles.' },
      { id: 'own', order: 2, description: 'Edited' },
    ],
  }));
  const data = readManagement();
  expect(data.categories.map(item => item.description)).toEqual(['Nexuno original titles.', 'Edited']);
  expect(data.company.name).toBe('Bhiyu Universum');
});

test('data saved with the short website text gets the full text and keeps edited records', () => {
  localStorage.setItem(key, JSON.stringify({
    contentVersion: 2,
    company: { name: 'Nexuno', summary: 'Our own summary' },
    pages: [
      { id: 'terms', name: 'Terms & Conditions', state: 'Draft', body: 'Short terms', updated: '' },
      { id: 'about', name: 'About Nexuno', state: 'Published', body: 'Edited about', updated: '2026-12-01' },
      { id: 'subscription', name: 'Subscription Policy', state: 'Draft', body: '', updated: '' },
    ],
    faqs: [
      { id: 'w1', name: 'What is Nexuno?', answer: 'Short answer' },
      { id: 'w5', name: 'Edited payment question', answer: 'Edited answer' },
      { id: 'own', name: 'Our own question', answer: 'Our own answer' },
    ],
  }));
  const data = readManagement();
  expect(data.company.summary).toBe('Our own summary');
  expect(data.pages.find(page => page.id === 'terms').body).toContain('Force majeure');
  expect(data.pages.find(page => page.id === 'about').body).toBe('Edited about');
  expect(data.pages.map(page => page.id)).toEqual([...siteContent.pages.map(page => page.id), 'subscription']);
  expect(data.faqs.find(faq => faq.id === 'w1').name).toBe('What is NEXUNO?');
  expect(data.faqs.find(faq => faq.id === 'w5').answer).toBe('Edited answer');
  expect(data.faqs).toHaveLength(siteContent.faqs.length + 1);
});
