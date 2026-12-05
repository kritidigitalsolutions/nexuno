export const adminSections = [
  { label: 'CATALOG', pages: [['Categories', 'tag']] },
  { label: 'MEMBERSHIP', pages: [['Users', 'people'], ['Subscribed Users', 'member'], ['Plans', 'layers'], ['Payment Gateway', 'card']] },
  { label: 'APP MANAGEMENT', pages: [['Notifications', 'bell'], ['Company Info', 'building'], ['Help & Support', 'help'], ['Settings', 'settings']] },
];

export const adminPageNames = adminSections.flatMap(group => group.pages.map(([name]) => name));
export const notificationTypes = ['New Releases', 'Episodes', 'Subscriptions', 'Offers', 'Continue Watching'];
export const issueTypes = ['Playback Problem', 'Subscription & Payments', 'Account & Login', 'Other'];

export const planCycles = ['Monthly', 'Yearly'];
export const streamingQuality = ['360p', '480p', '720p', '1080p', '4K'];
export const preferenceLanguages = ['Hindi', 'English', 'Tamil', 'Telugu', 'Bengali', 'Marathi'];
