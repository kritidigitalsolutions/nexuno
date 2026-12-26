// Shared by the React pages and by scripts/sync-admin.mjs, so it must not import Vite-only files.

/** Company details the client still has to supply show these labels. */
export const detailLabels = {
  phone: 'phone number', supportHours: 'support hours', address: 'registered address', llpin: 'LLPIN', gstin: 'GST number',
  grievanceName: "Grievance Officer's name", grievanceEmail: "Grievance Officer's email", grievancePhone: "Grievance Officer's phone",
  selfRegulatoryBody: 'name of the self-regulating body', courtCity: 'city and state', effectiveDate: 'date', lastUpdated: 'date',
};
export const missingDetails = company => Object.keys(detailLabels).filter(key => !company[key]);

/** Department addresses. While one is empty, the support address is shown so that mail still arrives. */
export const departmentEmails = ['partnershipsEmail', 'copyrightEmail', 'privacyEmail', 'legalEmail', 'refundsEmail'];
export function detailValue(company, key) {
  if (!(key in company)) throw new Error(`Unknown placeholder {{${key}}}`);
  return company[key] || (departmentEmails.includes(key) ? company.email : '');
}

/** Pages written in content/*.md. `adminId` is the page's id in the Studio Panel. */
export const documents = [
  { path: '/about', file: 'about', adminId: 'about', title: 'About us', description: 'What NEXUNO – Next Universal Network is, its vision and mission, and who runs it.' },
  { path: '/originals', file: 'originals', adminId: 'originals', title: 'NEXUNO Originals', description: 'Original productions, exclusive collaborations and curated stories from NEXUNO.' },
  { path: '/legal', file: 'legal', adminId: 'legal', title: 'Legal details', policy: true, description: 'Company details, Grievance Officer, content licensing and age ratings for NEXUNO.' },
  { path: '/privacy', file: 'privacy', adminId: 'privacy', title: 'Privacy Policy', policy: true, dated: true, showUpdated: true, description: 'What information NEXUNO collects, why, and how to delete your account.' },
  { path: '/terms', file: 'terms', adminId: 'terms', title: 'Terms & Conditions', policy: true, dated: true, description: 'The terms for using the NEXUNO app and website.' },
  { path: '/refund', file: 'refund', adminId: 'refunds', title: 'Refund & Cancellation Policy', policy: true, dated: true, description: 'When NEXUNO refunds a payment, how cancellation works and how to ask for a refund.' },
  { path: '/copyright', file: 'copyright', adminId: 'copyright', title: 'Copyright and Content Complaints Policy', policy: true, description: 'How to report content on NEXUNO that infringes your copyright or trademark.' },
  { path: '/intellectual-property', file: 'intellectual-property', adminId: 'intellectual-property', title: 'Intellectual Property Declaration', policy: true, description: 'Trademark, copyright and brand ownership of NEXUNO – Next Universal Network.' },
  { path: '/accessibility', file: 'accessibility', adminId: 'accessibility', title: 'Accessibility Statement', policy: true, description: 'How NEXUNO supports accessibility and how to ask for help.' },
];

/** Section address. The number of a numbered heading is left out, so links survive renumbering. */
export const slug = text => text.toLowerCase().replace(/^\d+\.\s+/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Small Markdown subset: "## heading", "### smaller heading", "- list", "1. step", "| label | value |" and paragraphs. */
export function parseBlocks(source) {
  return source.replace(/\r\n/g, '\n').trim().split(/\n{2,}/).map(block => {
    const lines = block.split('\n');
    if (block.startsWith('## ')) return { type: 'heading', text: block.slice(3) };
    if (block.startsWith('### ')) return { type: 'subheading', text: block.slice(4) };
    if (lines.every(line => /^\d+\. /.test(line))) return { type: 'steps', items: lines.map(line => line.replace(/^\d+\. /, '')) };
    if (lines.every(line => line.startsWith('- '))) return { type: 'list', items: lines.map(line => line.slice(2)) };
    if (lines.every(line => line.startsWith('| '))) {
      return { type: 'table', rows: lines.map(line => line.split('|').slice(1, 3).map(cell => cell.trim())) };
    }
    return { type: 'paragraph', text: block };
  });
}

/** The same text without markup, for the Studio Panel's plain-text editor. */
export const toPlainText = (source, company) => source.replace(/\r\n/g, '\n').trim()
  .replace(/^#{2,3} /gm, '').replace(/\*\*/g, '').replace(/\[(.+?)\]\(.+?\)/g, '$1')
  .replace(/^\| (.+?) \| (.+?) \|$/gm, '$1: $2')
  .replace(/\{\{(\w+)\}\}/g, (_, key) => detailValue(company, key) || `[To be added: ${detailLabels[key] ?? key}]`);
