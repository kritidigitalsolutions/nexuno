import { useState } from 'react';
import Directory from './pages/Directory';
import Plans from './pages/Plans';
import Categories from './pages/Categories';
import Notifications from './pages/Notifications';
import CompanyInfo from './pages/CompanyInfo';
import Payments from './pages/Payments';
import Support from './pages/Support';
import Settings from './pages/Settings';
import { Downloads, FeatureDrafts, Watchlist } from './pages/AdditionalPages';
import './Management.css';

const screens = {
  'Categories': Categories, 'Users': Directory, 'Subscribed Users': Directory, 'Subscriber Plans': Plans,
  'Payment Gateway': Payments, 'Notifications': Notifications, 'Company Info': CompanyInfo,
  'Help & Support': Support, 'Settings': Settings,
  'Google AdMob': FeatureDrafts, 'Push Notifications': FeatureDrafts, 'Legal Policies': CompanyInfo,
  'Banners': FeatureDrafts, 'Watchlist': Watchlist, 'Downloads': Downloads, 'Avatars': FeatureDrafts,
};

export default function Management({ page, data, onSave, titles }) {
  const [error, setError] = useState('');
  const Screen = screens[page];
  async function commit(group, record, message = 'Changes saved.') {
    try {
      await onSave(group, record, message);
      setError('');
      return true;
    } catch (error) {
      setError(error.message || 'Changes could not be saved.');
      return false;
    }
  }
  return <div className="op-view">
    {error && <p className="editor-feedback" role="alert">{error}</p>}
    <Screen page={page} legalOnly={page === 'Legal Policies'} data={data} commit={commit} titles={titles} subscriptions={page === 'Subscribed Users'} />
  </div>;
}
