import { useState } from 'react';
import DetailsDrawer, { DetailsState } from 'shared/ui/DetailsDrawer';
import useRecord from 'shared/lib/useRecord';
import { displayName, StateBadge } from '../components/AdminUi';
import { loadViewer } from '../viewerRepository';
import { ActivityList, AppSettings, Overview, Payments, SignIns } from './ViewerSections';

const sections = [
  ['overview', 'Overview', 'profile'],
  ['watchlist', 'Watchlist', 'bookmark'],
  ['watchHistory', 'Watch history', 'clock', 'History'],
  ['payments', 'Plans and payments', 'card', 'Payments'],
  ['signIns', 'Devices and sign-ins', 'push', 'Devices'],
  ['settings', 'App settings', 'settings', 'Settings'],
];

function Section({ section, viewer, data }) {
  switch (section) {
    case 'watchlist': return <ActivityList key={section} label="Watchlist" icon="bookmark" dateKey="addedAt" dateWord="Saved"
      empty="No titles saved to the watchlist." entries={viewer.watchlist} profiles={viewer.profiles} />;
    case 'watchHistory': return <ActivityList key={section} label="Watch history" icon="clock" dateKey="lastWatchedAt" dateWord="Watched" playback
      empty="No watch history recorded." entries={viewer.watchHistory} profiles={viewer.profiles} />;
    case 'payments': return <Payments viewer={viewer} />;
    case 'signIns': return <SignIns viewer={viewer} />;
    case 'settings': return <AppSettings viewer={viewer} />;
    default: return <Overview viewer={viewer} data={data} />;
  }
}

/** Users → View: everything the backend stores about one viewer. */
export default function ViewerDetailsDrawer({ account, data, onEdit, onClose }) {
  const [section, setSection] = useState('overview');
  const { record: viewer, error, retry } = useRecord(loadViewer, account.id);
  return <DetailsDrawer title="Account details" description="Viewer profile and activity" tabs={sections} tab={section} onTab={setSection}
    identity={<>{displayName(account)}<StateBadge state={account.state} /></>} onClose={onClose}
    actions={<button type="button" className="button primary" onClick={onEdit}>Edit user</button>}>
    {viewer ? <Section section={section} viewer={viewer} data={data} /> : <DetailsState label="account" error={error} onRetry={retry} />}
  </DetailsDrawer>;
}
