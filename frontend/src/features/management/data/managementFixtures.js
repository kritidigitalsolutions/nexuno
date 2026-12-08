export const managementFixtures = {
  company: {
    name: 'Bhiyu Universum', legalName: 'Bhiyu Universum LLP', email: 'support@bhiyuuniversum.com',
    website: '', phone: '', address: '',
    summary: 'An entertainment platform for movies, web series, and originals.',
  },
  pages: [
    { id: 'about', name: 'About Bhiyu', state: 'Draft', body: 'Bhiyu Universum brings movies, web series, and originals together in one app.', updated: '' },
    { id: 'privacy', name: 'Privacy Policy', state: 'Draft', body: '', updated: '' },
    { id: 'terms', name: 'Terms & Conditions', state: 'Draft', updated: '', body: [
      'By accessing or using Bhiyu Universum, you agree to the following terms:',
      'Account: Provide accurate information and keep your login credentials secure.',
      'Subscription: Paid content requires an active subscription. Applicable charges and renewal terms will be displayed before payment.',
      'Content Usage: Movies, series and other content are for personal viewing only. Unauthorized copying or distribution is prohibited.',
      'User Conduct: Do not misuse, hack or disrupt the platform.',
      'Privacy: Your personal information will be handled according to our Privacy Policy.',
      'Service Availability: Content availability and streaming services may change due to technical or licensing requirements.',
      'Account Termination: Accounts violating these terms may be suspended or terminated.',
      'Updates: Bhiyu Universum LLP may update these terms when required.',
      'Contact Us: support@bhiyuuniversum.com',
      'By continuing to use Bhiyu Universum, you acknowledge and accept these Terms & Conditions.',
    ].join('\n\n') },
    { id: 'refunds', name: 'Refund & Cancellation Policy', state: 'Draft', body: '', updated: '' },
    { id: 'subscription', name: 'Subscription Policy', state: 'Draft', body: '', updated: '' },
  ],
  plans: [
    { id: 'basic', name: 'Basic', amount: 149, cycle: 'Monthly', quality: '720p', screens: 1, devices: 1, downloads: false, kids: false, state: 'Active', description: 'For individual viewing.' },
    { id: 'premium', name: 'Premium', amount: 299, cycle: 'Monthly', quality: '1080p', screens: 2, devices: 3, downloads: true, kids: false, state: 'Active', description: 'For watching across multiple devices.' },
    { id: 'family', name: 'Family', amount: 449, cycle: 'Monthly', quality: '4K', screens: 4, devices: 6, downloads: true, kids: true, state: 'Active', description: 'For shared and kids profiles.' },
  ],
  users: [
    { id: 'u1', name: 'Anaya Sharma', email: 'anaya@example.test', joined: '2026-11-26', state: 'Active', language: 'Hindi' },
    { id: 'u2', name: 'Rohan Das', email: 'rohan@example.test', joined: '2026-11-20', state: 'Active', language: 'Bengali' },
    { id: 'u3', name: 'Meera Patil', email: 'meera@example.test', joined: '2026-11-08', state: 'Active', language: 'Marathi' },
    { id: 'u4', name: 'Kabir Verma', email: 'kabir@example.test', joined: '2026-10-12', state: 'Suspended', language: 'Hindi' },
  ],
  subscriptions: [
    { id: 's1', user: 'u1', plan: 'premium', state: 'Active', subscribedAt: '2026-11-26', renewal: '2026-12-26', expiresAt: '2026-12-26' },
    { id: 's2', user: 'u2', plan: 'family', state: 'Active', subscribedAt: '2026-11-20', renewal: '2026-12-20', expiresAt: '2026-12-20' },
    { id: 's3', user: 'u4', plan: 'basic', state: 'Expired', renewal: '2026-11-12' },
  ],
  categories: [
    { id: 'movies', name: 'Movies', slug: 'movies', description: 'Feature films and short films.', order: 1, state: 'Visible' },
    { id: 'series', name: 'Web Series', slug: 'web-series', description: 'Season-based and episodic titles.', order: 2, state: 'Visible' },
    { id: 'originals', name: 'Originals', slug: 'originals', description: 'Bhiyu original titles.', order: 3, state: 'Visible' },
    { id: 'comedy', name: 'Comedy', slug: 'comedy', description: 'Comedy films and series.', order: 4, state: 'Visible' },
  ],
  notifications: [
    { id: 'n1', name: 'New movie released', message: 'A new movie is available to watch on Bhiyu.', type: 'New Releases', audience: 'All users', state: 'Published', updated: '2026-11-28' },
    { id: 'n2', name: 'Your next episode is ready', message: 'Continue your series from My Space.', type: 'Episodes', audience: 'Subscribers', state: 'Draft', updated: '2026-11-29' },
  ],
  gateway: { provider: 'Razorpay', merchant: '', webhook: '', upi: true, cards: true, netBanking: false },
  transactions: [
    { id: 'txn_demo_101', user: 'u1', plan: 'Premium', amount: 299, method: 'UPI', state: 'Paid', date: '2026-11-26' },
    { id: 'txn_demo_102', user: 'u2', plan: 'Family', amount: 449, method: 'Card', state: 'Paid', date: '2026-11-20' },
    { id: 'txn_demo_103', user: 'u3', plan: 'Basic', amount: 149, method: 'Net Banking', state: 'Failed', date: '2026-11-14' },
  ],
  faqs: [
    { id: 'f1', name: 'How do I change my subscription?', answer: 'Open My Space and select Subscription Plans to view your membership and available plans.', type: 'Subscription & Payments', state: 'Published' },
    { id: 'f2', name: 'How do I download content?', answer: 'When your plan and a title support downloads, use the download control on the title and find it in Your Downloads.', type: 'Playback Problem', state: 'Published' },
    { id: 'f3', name: 'How do I manage devices?', answer: 'Open My Space and review your account and membership settings.', type: 'Account & Login', state: 'Draft' },
  ],
  tickets: [
    { id: 't1', name: 'Video stops midway', email: 'rohan@example.test', type: 'Playback Problem', message: 'The video paused while streaming on my phone.', reply: '', state: 'Open' },
    { id: 't2', name: 'Question about renewal', email: 'anaya@example.test', type: 'Subscription & Payments', message: 'Where can I check my next billing date?', reply: 'The next billing date appears under My Space and Subscription Plans.', state: 'Resolved' },
  ],
  settings: {
    videoQuality: 'Auto', audioLanguage: 'Hindi', subtitleLanguage: 'Off', autoplay: true, skipIntro: false,
    autoplayPreviews: false, pictureInPicture: true, subtitles: false, dataSaver: false, parental: false,
    allNotifications: true, releases: true, episodes: true, reminders: false, billing: false, promotions: false,
    defaultTheme: 'Dark',
  },
};
