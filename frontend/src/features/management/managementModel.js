export const adminSections = [
  { label: 'CATALOG', pages: [['Categories', 'tag'], ['Banners', 'image']] },
  { label: 'MEMBERSHIP', pages: [['Users', 'people'], ['Subscribed Users', 'member'], ['Subscriptions', 'layers']] },
  { label: 'APP MANAGEMENT', pages: [['Notifications', 'bell'], ['Push Notifications', 'push'], ['Company Info', 'building'], ['Legal Policies', 'document'], ['Help & Support', 'help'], ['Settings', 'settings']] },
  { label: 'APP EXPERIENCE', pages: [['Avatars', 'profile']] },
  { label: 'ADVERTISING', pages: [['Google AdMob', 'megaphone']] },
];

export const adminPageNames = adminSections.flatMap(group => group.pages.map(([name]) => name));
export const notificationTypes = ['New Releases', 'Episodes', 'Subscriptions', 'Offers', 'Continue Watching'];
export const issueTypes = ['Playback Problem', 'Subscription & Payments', 'Account & Login', 'Other'];

export const planCycles = ['Monthly', 'Yearly'];
export const streamingQuality = ['360p', '480p', '720p', '1080p', '4K'];

/** Choices of the app's own settings screens (doc: PUT /api/app/preferences). */
export const preferenceLanguages = ['Hindi', 'English', 'Tamil', 'Telugu', 'Bengali', 'Marathi', 'Kannada'];
export const playbackQuality = ['Auto', '1080p', '720p', '480p', '360p', 'Data Saver'];

/** Google AdMob ad units; the app reads them from GET /api/app/ads. */
export const adPlatforms = ['Android', 'iOS'];
export const adFormats = ['Banner', 'Interstitial', 'Rewarded', 'Native', 'App open'];
export const adPlacements = ['Home', 'Title details', 'Player', 'Search', 'Downloads', 'Other'];
