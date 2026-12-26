import { useCallback, useMemo, useState } from 'react';
import { RecordSaveError } from './components/AdminUi';
import LiveDirectory from './pages/LiveDirectory';
import Plans from './pages/Plans';
import Categories from './pages/Categories';
import Notifications from './pages/Notifications';
import PushNotifications from './pages/PushNotifications';
import CompanyInfo from './pages/CompanyInfo';
import Support from './pages/Support';
import Settings from './pages/Settings';
import AdUnits from './pages/AdUnits';
import Avatars from './pages/Avatars';
import Banners from './pages/Banners';
import './Management.css';

const screens = {
  'Categories': Categories, 'Users': LiveDirectory, 'Subscribed Users': LiveDirectory, 'Subscriptions': Plans,
  'Notifications': Notifications, 'Company Info': CompanyInfo,
  'Help & Support': Support, 'Settings': Settings,
  'Google AdMob': AdUnits, 'Push Notifications': PushNotifications, 'Legal Policies': CompanyInfo,
  'Banners': Banners, 'Avatars': Avatars,
};

/**
 * Admin pages. Each one loads its own records and saves with `run(work, message)`: it awaits the backend
 * call, then shows `message` (text, or a function of the answer), or the reason it failed (in the open
 * dialog, else on the page).
 */
export default function Management({ page, onNotice, ...props }) {
  const [error, setError] = useState('');
  const [dialogs, setDialogs] = useState(0);
  const saveError = useMemo(() => ({
    error,
    clear: () => setError(''),
    enter() {
      setDialogs(count => count + 1);
      return () => setDialogs(count => count - 1);
    },
  }), [error]);
  const Screen = screens[page];

  const run = useCallback(async (work, message) => {
    setError('');
    try {
      const result = await work();
      onNotice(typeof message === 'function' ? message(result) : message);
      return true;
    } catch (issue) {
      setError(issue.message || 'Changes could not be saved.');
      return false;
    }
  }, [onNotice]);

  return <RecordSaveError.Provider value={saveError}><div className="op-view">
    {error && !dialogs && <p className="editor-feedback" role="alert">{error}</p>}
    <Screen page={page} run={run} {...props} />
  </div></RecordSaveError.Provider>;
}
