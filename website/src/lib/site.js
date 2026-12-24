import site from '../../content/site.json';
import { documents } from './content.js';

export default site;
export const { company, links, plans, faqs } = site;

export const mainNav = [['/', 'Home'], ['/about', 'About us'], ['/#plans', 'Plans'], ['/faqs', 'FAQs'], ['/contact', 'Contact']];
export const legalNav = documents.filter(page => page.policy).map(page => [page.path, page.title]);
export const storeLinks = [['googlePlay', 'Get it on Google Play'], ['appStore', 'Download on the App Store']].filter(([key]) => links[key]);
export const socialLinks = [['instagram', 'Instagram'], ['youtube', 'YouTube'], ['facebook', 'Facebook']].filter(([key]) => links[key]);

const cheapest = Math.min(...plans.map(plan => plan.price));
/** Title and description of every page. The build writes one HTML file per path. */
export const pageMeta = {
  '/': { title: 'Nexuno: movies, web series and originals', description: `Nexuno is a streaming app for movies, web series and originals. Plans start at ₹${cheapest} plus GST for 30 days, with no automatic renewal.` },
  '/faqs': { title: 'FAQs | Nexuno', description: 'Answers about Nexuno accounts, plans, payments, downloads and parental controls.' },
  '/contact': { title: 'Contact and support | Nexuno', description: 'Contact Nexuno support about your account, a payment or a playback problem.' },
  ...Object.fromEntries(documents.map(page => [page.path, { title: `${page.title} | Nexuno`, description: page.description }])),
};
export const notFoundMeta = { title: 'Page not found | Nexuno', description: 'This page does not exist.' };
/** "/about/" and "/about" are the same page. */
export const cleanPath = pathname => pathname.replace(/\/+$/, '') || '/';
