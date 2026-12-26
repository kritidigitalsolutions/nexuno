import siteContent from './siteContent.json';

const contentVersion = 3;
/** Demo text shipped before the Nexuno website. A value that still matches it was never edited. */
const oldCompany = { name: 'Bhiyu Universum', summary: 'An entertainment platform for movies, web series, and originals.' };
const oldFaqs = {
  f1: 'Open My Space and select Subscription Plans to view your membership and available plans.',
  f2: 'When your plan and a title support downloads, use the download control on the title and find it in Your Downloads.',
  f3: 'Open My Space and review your account and membership settings.',
};

/** Website text before version 3. A value that still matches it was never edited. */
const oldSummary = 'Nexuno is a streaming app for movies, web series and originals, run by Bhiyu Universum LLP.';
const oldWebsiteFaqs = {
  w1: 'What is Nexuno?', w2: 'How do I create an account?', w5: 'Which payment methods can I use?',
  w8: 'The video keeps stopping. How can I fix it?', w11: 'How do I delete my account?',
};

/** The website's pages, except those edited in the Studio Panel, followed by the panel's own pages. */
function websitePages(savedPages) {
  // Saving a page in the Studio Panel always sets its "updated" date.
  const edited = new Map(savedPages.filter(page => page.updated).map(page => [page.id, page]));
  const ids = new Set(siteContent.pages.map(page => page.id));
  return [...siteContent.pages.map(page => edited.get(page.id) ?? page), ...savedPages.filter(page => !ids.has(page.id))];
}

/** Version 1: the website's company profile, pages and FAQs. Edited records are kept. */
function addWebsiteText(saved) {
  const next = { ...saved };
  if (saved.company) {
    next.company = Object.fromEntries(Object.entries(saved.company)
      .map(([field, value]) => [field, value === oldCompany[field] ? siteContent.company[field] : value]));
  }
  if (saved.pages) next.pages = websitePages(saved.pages);
  if (saved.faqs) next.faqs = [...siteContent.faqs, ...saved.faqs.filter(faq => oldFaqs[faq.id] !== faq.answer)];
  return next;
}

/** Version 2: the new brand name in the demo category and notification, unless they were edited. */
function renameDemoText(saved) {
  const next = { ...saved };
  if (saved.categories) next.categories = saved.categories.map(item => (
    item.description === 'Bhiyu original titles.' ? { ...item, description: 'Nexuno original titles.' } : item));
  if (saved.notifications) next.notifications = saved.notifications.map(item => (
    item.message === 'A new movie is available to watch on Bhiyu.' ? { ...item, message: 'A new movie is available to watch on Nexuno.' } : item));
  return next;
}

/** Version 3: the full company, policy and FAQ text of the website. Edited records are kept. */
function addFullWebsiteText(saved) {
  const next = { ...saved };
  if (saved.company?.summary === oldSummary) next.company = { ...saved.company, summary: siteContent.company.summary };
  if (saved.pages) next.pages = websitePages(saved.pages);
  if (saved.faqs) {
    const current = new Map(saved.faqs.map(faq => [faq.id, faq]));
    const ids = new Set(siteContent.faqs.map(faq => faq.id));
    next.faqs = [
      ...siteContent.faqs.map(faq => {
        const old = current.get(faq.id);
        return !old || old.name === oldWebsiteFaqs[faq.id] ? faq : old;
      }),
      ...saved.faqs.filter(faq => !ids.has(faq.id)),
    ];
  }
  return next;
}

/** Updates data already saved in this browser, once per version. */
export function addSiteContent(saved) {
  const version = saved?.contentVersion ?? 0;
  if (!saved || version >= contentVersion) return saved;
  let next = version < 1 ? addWebsiteText(saved) : saved;
  if (version < 2) next = renameDemoText(next);
  return { ...addFullWebsiteText(next), contentVersion };
}
