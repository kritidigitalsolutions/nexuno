// Copies the company profile, pages and FAQs from content/ into the Studio Panel, and lists what the
// client still has to supply. With --check it writes nothing and fails while anything is missing.
import { readFileSync, writeFileSync } from 'node:fs';
import { departmentEmails, documents, missingDetails, toPlainText } from '../src/lib/content.js';

const read = name => readFileSync(new URL(`../content/${name}`, import.meta.url), 'utf8');
const { company, faqs, policiesApproved } = JSON.parse(read('site.json'));
const { samples, heroPosters } = JSON.parse(read('titles.json'));
const checkOnly = process.argv.includes('--check');

if (!checkOnly) {
  const { name, legalName, email, website, phone, address, summary } = company;
  writeFileSync(new URL('../../frontend/src/features/management/data/siteContent.json', import.meta.url), `${JSON.stringify({
    company: { name, legalName, email, website, phone, address, summary },
    pages: documents.map(page => ({
      id: page.adminId, name: page.adminId === 'about' ? `About ${name}` : page.title,
      state: policiesApproved ? 'Published' : 'Draft', updated: '', body: toPlainText(read(`${page.file}.md`), company),
    })),
    faqs: faqs.map(({ id, question, answer, type }) => ({ id, name: question, answer: toPlainText(answer, company), type, state: 'Published' })),
  }, null, 2)}\n`);
  console.log('Updated the Studio Panel content.');
}
const missing = missingDetails(company);
if (missing.length) console.log(`Still needed in content/site.json: ${missing.join(', ')}`);
const shared = departmentEmails.filter(key => !company[key]);
if (shared.length) console.log(`These show ${company.email} until they are filled: ${shared.join(', ')}`);
if (!policiesApproved) console.log('Policies are drafts. Set "policiesApproved" to true after approval.');
if (samples) console.log('The home page shows sample titles. Replace them in content/titles.json, then set "samples" to false.');
if (!heroPosters.rightsConfirmed) console.log('Confirm the rights to the posters in the X (content/titles.json, "heroPosters"), then set "rightsConfirmed" to true.');
if (checkOnly && (missing.length || !policiesApproved || samples || !heroPosters.rightsConfirmed)) process.exitCode = 1;
