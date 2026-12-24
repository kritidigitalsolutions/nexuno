// Shared by the React pages and by scripts/sync-admin.mjs, so it must not import Vite-only files.

/** Company details the client still has to supply show these labels. */
export const detailLabels = {
  phone: 'phone number', supportHours: 'support hours', address: 'registered address', llpin: 'LLPIN', gstin: 'GST number',
  grievanceName: "Grievance Officer's name", grievanceEmail: "Grievance Officer's email", grievancePhone: "Grievance Officer's phone",
  selfRegulatoryBody: 'name of the self-regulating body', courtCity: 'city', effectiveDate: 'date',
};
export const missingDetails = company => Object.keys(detailLabels).filter(key => !company[key]);

/** Pages written in content/*.md. `adminId` is the page's id in the Studio Panel. */
export const documents = [
  { path: '/about', file: 'about', adminId: 'about', title: 'About us', description: 'What Nexuno is and who runs it.' },
  { path: '/legal', file: 'legal', adminId: 'legal', title: 'Legal details', policy: true, description: 'Company details, Grievance Officer and age ratings for Nexuno.' },
  { path: '/privacy', file: 'privacy', adminId: 'privacy', title: 'Privacy Policy', policy: true, dated: true, description: 'What information Nexuno collects, why, and how to delete your account.' },
  { path: '/terms', file: 'terms', adminId: 'terms', title: 'Terms & Conditions', policy: true, dated: true, description: 'The terms for using the Nexuno app and website.' },
  { path: '/refund', file: 'refund', adminId: 'refunds', title: 'Refund Policy', policy: true, dated: true, description: 'When Nexuno refunds a payment and how to ask for one.' },
];

export const slug = text => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Small Markdown subset: "## heading", "- list", "| label | value |" and paragraphs. */
export function parseBlocks(source) {
  return source.replace(/\r\n/g, '\n').trim().split(/\n{2,}/).map(block => {
    const lines = block.split('\n');
    if (block.startsWith('## ')) return { type: 'heading', text: block.slice(3) };
    if (lines.every(line => line.startsWith('- '))) return { type: 'list', items: lines.map(line => line.slice(2)) };
    if (lines.every(line => line.startsWith('| '))) {
      return { type: 'table', rows: lines.map(line => line.split('|').slice(1, 3).map(cell => cell.trim())) };
    }
    return { type: 'paragraph', text: block };
  });
}

/** The same text without markup, for the Studio Panel's plain-text editor. */
export const toPlainText = (source, company) => source.replace(/\r\n/g, '\n').trim()
  .replace(/^## /gm, '').replace(/\*\*/g, '').replace(/\[(.+?)\]\(.+?\)/g, '$1')
  .replace(/^\| (.+?) \| (.+?) \|$/gm, '$1: $2')
  .replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in company)) throw new Error(`Unknown placeholder {{${key}}}`);
    return company[key] || `[To be added: ${detailLabels[key] ?? key}]`;
  });
