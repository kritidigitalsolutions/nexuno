import siteContent from './siteContent.json';
import { managementFixtures } from './managementFixtures';
import { readManagement, saveManagement } from './demoManagement';

const key = 'bhiyu-admin-management-v1';
beforeEach(() => localStorage.removeItem(key));
afterEach(() => localStorage.removeItem(key));

test('the Studio Panel starts with the website content', () => {
  expect(managementFixtures.company.name).toBe('Nexuno');
  expect(managementFixtures.pages.map(page => page.id)).toEqual(['about', 'legal', 'privacy', 'terms', 'refunds', 'subscription']);
  expect(managementFixtures.faqs).toHaveLength(siteContent.faqs.length);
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
  expect(data.pages.find(page => page.id === 'privacy').body).toContain('What we collect');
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
