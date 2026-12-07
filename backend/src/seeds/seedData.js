const TERMS_ITEMS = [
  {
    order: 1,
    title: 'Account',
    text: 'Provide accurate information and keep your login credentials secure.',
  },
  {
    order: 2,
    title: 'Subscription',
    text: 'Paid content requires an active subscription. Applicable charges and renewal terms will be displayed before payment.',
  },
  {
    order: 3,
    title: 'Content Usage',
    text: 'Movies, series and other content are for personal viewing only. Unauthorized copying or distribution is prohibited.',
  },
  {
    order: 4,
    title: 'User Conduct',
    text: 'Do not misuse, hack or disrupt the platform.',
  },
  {
    order: 5,
    title: 'Privacy',
    text: 'Your personal information will be handled according to our Privacy Policy.',
  },
  {
    order: 6,
    title: 'Service Availability',
    text: 'Content availability and streaming services may change due to technical or licensing requirements.',
  },
  {
    order: 7,
    title: 'Account Termination',
    text: 'Accounts violating these terms may be suspended or terminated.',
  },
  {
    order: 8,
    title: 'Updates',
    text: 'Bhiyu Universum LLP may update these terms when required.',
  },
];

const TERMS_INTRO = 'By accessing or using Bhiyu Universum, you agree to the following terms:';
const TERMS_CONTACT = 'support@bhiyuuniversum.com';
const TERMS_FOOTER = 'By continuing to use Bhiyu Universum, you acknowledge and accept these Terms & Conditions.';

export const DEFAULT_TERMS_AND_CONDITIONS = {
  key: 'default',
  title: 'Terms & Conditions',
  intro: TERMS_INTRO,
  items: TERMS_ITEMS,
  contactEmail: TERMS_CONTACT,
  footer: TERMS_FOOTER,
  body: [
    TERMS_INTRO,
    ...TERMS_ITEMS.map(item => `${item.order}. ${item.title}: ${item.text}`),
    `Contact Us: ${TERMS_CONTACT}`,
    TERMS_FOOTER,
  ].join('\n\n'),
  version: '1.0',
  effectiveDate: '2026-12-01',
  state: 'Published',
};

export const DEFAULT_FAQS = [
  {
    order: 1,
    question: 'How do I change my subscription?',
    answer: 'Go to My Space > Subscription and choose the plan you want. Your new plan starts from the next billing cycle.',
    category: 'Subscription & Payments',
    state: 'Published',
  },
  {
    order: 2,
    question: 'How do I download content?',
    answer: 'When your plan and a title support downloads, tap the download icon on the title page and find it in Your Downloads.',
    category: 'Playback Problem',
    state: 'Published',
  },
  {
    order: 3,
    question: 'How do I manage devices?',
    answer: 'Open My Space and review your account and membership settings to manage active devices.',
    category: 'Account & Login',
    state: 'Published',
  },
  {
    order: 4,
    question: 'How do I reset my password?',
    answer: 'Tap Forgot Password on the login screen, enter your registered email or mobile number, and verify with the OTP or reset link.',
    category: 'Account & Login',
    state: 'Published',
  },
  {
    order: 5,
    question: 'How do I update my payment method?',
    answer: 'Go to My Space > Subscription > Payment Method to update your UPI, card, or net-banking option before the next renewal.',
    category: 'Subscription & Payments',
    state: 'Published',
  },
  {
    order: 6,
    question: 'How do I cancel my subscription?',
    answer: 'Go to My Space > Subscription and select Cancel Subscription before your next billing date. Access continues until the end of the current cycle.',
    category: 'Subscription & Payments',
    state: 'Published',
  },
];

export const HELP_SUPPORT_CONFIG = {
  heading: 'How can we help you?',
  subtitle: 'Find answers to common questions or contact our support team',
  actionLabel: 'Contact Support',
  supportEmail: 'support@bhiyuuniversum.com',
};
