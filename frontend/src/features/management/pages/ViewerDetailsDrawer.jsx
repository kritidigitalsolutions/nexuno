import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from 'shared/ui/Icon';
import { displayName, StateBadge } from '../components/AdminUi';
import useViewer from './useViewer';
import { ActivityList, AppSettings, Overview, Payments, SignIns } from './ViewerSections';
import './ViewerDetailsDrawer.css';

const sections = [
  ['overview', 'Overview', 'profile', 'Overview'],
  ['watchlist', 'Watchlist', 'bookmark', 'Watchlist'],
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
export default function ViewerDetailsDrawer({ account, data, onEdit, onClose, onSignIn }) {
  const dialog = useRef(null);
  const heading = useRef(null);
  const body = useRef(null);
  const headingId = useId();
  const [section, setSection] = useState('overview');
  const { viewer, error, retry } = useViewer(account.id, onSignIn);

  useEffect(() => {
    const trigger = document.activeElement;
    const element = dialog.current;
    if (typeof element.showModal === 'function') element.showModal();
    else element.setAttribute('open', '');
    heading.current?.focus({ preventScroll: true });
    return () => {
      if (element.open && typeof element.close === 'function') element.close();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  function choose(key) {
    setSection(key);
    if (body.current) body.current.scrollTop = 0;
  }

  return createPortal(<dialog className="viewer-details-drawer" ref={dialog} aria-labelledby={headingId}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="viewer-drawer-layout">
      <header className="viewer-drawer-header">
        <div><h2 id={headingId} ref={heading} tabIndex={-1}>Account details</h2>
          <p>Viewer profile and activity</p></div>
        <button type="button" className="icon-button" aria-label="Close account details" onClick={onClose}><Icon name="close" /></button>
      </header>
      <div className="viewer-drawer-nav">
        <div className="viewer-drawer-identity">{displayName(account)}<StateBadge state={account.state} /></div>
        <div className="viewer-drawer-tabs" role="group" aria-label="Account detail sections">
          {sections.map(([key, label, icon, short]) => <button className="choice-button" type="button" key={key}
            aria-label={label} title={label} aria-pressed={section === key} onClick={() => choose(key)}>
            <Icon name={icon} size={18} /><span>{short}</span>
          </button>)}
        </div>
      </div>
      <div ref={body} className="viewer-drawer-body">
        {viewer ? <Section section={section} viewer={viewer} data={data} />
          : error ? <div className="viewer-empty" role="alert">{error} <button className="text-button" type="button" onClick={retry}>Try again</button></div>
          : <p className="viewer-empty" role="status">Loading account…</p>}
      </div>
      <footer className="viewer-drawer-footer">
        <button type="button" className="button secondary" onClick={onClose}>Close</button>
        <button type="button" className="button primary" onClick={onEdit}>Edit user</button>
      </footer>
    </div>
  </dialog>, document.body);
}
