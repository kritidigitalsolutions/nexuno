import site from '../../content/site.json';
import { documents } from './content.js';

export default site;
export const { company, links, plans, faqs } = site;

export const mainNav = [['/', 'Home'], ['/about', 'About us'], ['/originals', 'Originals'], ['/#plans', 'Plans'], ['/faqs', 'FAQs'], ['/contact', 'Contact']];
export const brandLine = 'Entertainment Beyond Boundaries.';
export const footerNav = [
  ['Company', [['/about', 'About us'], ['/originals', 'NEXUNO Originals'], ['/contact', 'Contact us'], ['/contact#business-and-partnerships', 'Business and content partners']]],
  ['Help and support', [['/faqs', 'FAQs'], ['/contact#customer-support', 'Customer support'], ['/refund#how-to-request-a-refund', 'Payment support'], ['/copyright', 'Content complaints']]],
  ['Legal', [
    ['/legal', 'Legal details'], ['/privacy', 'Privacy Policy'], ['/terms', 'Terms & Conditions'], ['/refund', 'Refund & Cancellation Policy'],
    ['/privacy#cookies-and-tracking-technologies', 'Cookie Policy'], ['/copyright', 'Copyright Policy'], ['/intellectual-property', 'Intellectual Property Declaration'],
    ['/legal#grievance-officer', 'Grievance redressal'], ['/accessibility', 'Accessibility Statement'],
  ]],
];
export const storeLinks = [['googlePlay', 'Get it on Google Play'], ['appStore', 'Download on the App Store']].filter(([key]) => links[key]);
export const socialLinks = [['instagram', 'Instagram'], ['youtube', 'YouTube'], ['facebook', 'Facebook']].filter(([key]) => links[key]);

const cheapest = Math.min(...plans.map(plan => plan.price));
/** Title and description of every page. The build writes one HTML file per path. */
export const pageMeta = {
  '/': { title: 'NEXUNO: Entertainment Beyond Boundaries', description: `Movies, originals, web series, documentaries and much more, all in one place. Plans start at ₹${cheapest} plus GST for 30 days, with no automatic renewal.` },
  '/faqs': { title: 'FAQs | NEXUNO', description: 'Answers about NEXUNO accounts, plans, payments, downloads and parental controls.' },
  '/contact': { title: 'Contact and support | NEXUNO', description: 'Contact NEXUNO about your account, a payment, a playback problem, a partnership or a complaint.' },
  ...Object.fromEntries(documents.map(page => [page.path, { title: `${page.title.replace(/^NEXUNO /, '')} | NEXUNO`, description: page.description }])),
};
export const notFoundMeta = { title: 'Page not found | NEXUNO', description: 'This page does not exist.' };
/** "/about/" and "/about" are the same page. */
export const cleanPath = pathname => pathname.replace(/\/+$/, '') || '/';
