import { adminSections } from 'features/management/managementModel';

export const navigation = [
  { label: 'WORKSPACE', pages: [['Overview', 'grid'], ['Audience', 'people'], ['Analytics', 'chart']] },
  { ...adminSections[0], pages: [['Content Library', 'film'], ['Upload content', 'plus'], ...adminSections[0].pages] },
  ...adminSections.slice(1),
  { label: 'ACCOUNT', pages: [['Profile', 'profile'], ['Appearance', 'theme']] },
];
