import siteContent from './siteContent.json';

const contentVersion = 2;
/** Demo text shipped before the Nexuno website. A value that still matches it was never edited. */
const oldCompany = { name: 'Bhiyu Universum', summary: 'An entertainment platform for movies, web series, and originals.' };
const oldFaqs = {
  f1: 'Open My Space and select Subscription Plans to view your membership and available plans.',
  f2: 'When your plan and a title support downloads, use the download control on the title and find it in Your Downloads.',
  f3: 'Open My Space and review your account and membership settings.',
};

/** Version 1: the website's company profile, pages and FAQs. Edited records are kept. */
function addWebsiteText(saved) {
  const next = { ...saved };
  if (saved.company) {
    next.company = Object.fromEntries(Object.entries(saved.company)
      .map(([field, value]) => [field, value === oldCompany[field] ? siteContent.company[field] : value]));
  }
  if (saved.pages) {
    // Saving a page in the Studio Panel always sets its "updated" date.
    const edited = saved.pages.filter(page => page.updated);
    const kept = new Set(edited.map(page => page.id));
    const ids = new Set(siteContent.pages.map(page => page.id));
    next.pages = [
      ...siteContent.pages.map(page => (kept.has(page.id) ? edited.find(item => item.id === page.id) : page)),
      ...saved.pages.filter(page => !ids.has(page.id)),
    ];
  }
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

/** Updates data already saved in this browser, once per version. */
export function addSiteContent(saved) {
  const version = saved?.contentVersion ?? 0;
  if (!saved || version >= contentVersion) return saved;
  return { ...renameDemoText(version < 1 ? addWebsiteText(saved) : saved), contentVersion };
}
