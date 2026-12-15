import { useCallback, useState } from 'react';
import { RecordSaveError } from './components/AdminUi';
import LiveDirectory from './pages/LiveDirectory';
import Plans from './pages/Plans';
import Categories from './pages/Categories';
import Notifications from './pages/Notifications';
import PushNotifications from './pages/PushNotifications';
import CompanyInfo from './pages/CompanyInfo';
import Support from './pages/Support';
import Settings from './pages/Settings';
import { FeatureDrafts } from './pages/AdditionalPages';
import Avatars from './pages/Avatars';
import Banners from './pages/Banners';
import './Management.css';

const screens = {
  'Categories': Categories, 'Users': LiveDirectory, 'Subscribed Users': LiveDirectory, 'Subscriptions': Plans,
  'Notifications': Notifications, 'Company Info': CompanyInfo,
  'Help & Support': Support, 'Settings': Settings,
  'Google AdMob': FeatureDrafts, 'Push Notifications': PushNotifications, 'Legal Policies': CompanyInfo,
  'Banners': Banners, 'Avatars': Avatars,
};

export default function Management({ page, data, onSave, titles, notificationPath, onNotificationRoute }) {
  const [error, setError] = useState('');
  const clearError = useCallback(() => setError(''), []);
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
  return <RecordSaveError.Provider value={{ error, clear: clearError }}><div className="op-view">
    {error && <p className="editor-feedback" role="alert">{error}</p>}
    <Screen page={page} legalOnly={page === 'Legal Policies'} data={data} commit={commit} titles={titles} notificationPath={notificationPath} onNotificationRoute={onNotificationRoute} subscriptions={page === 'Subscribed Users'} />
  </div></RecordSaveError.Provider>;
}
