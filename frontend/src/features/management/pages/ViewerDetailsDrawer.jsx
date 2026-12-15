import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AssetImage } from 'features/catalog/components/AssetPreview';
import { isDemo } from 'shared/api/client';
import { dateLabel } from 'shared/lib/formatters';
import { Badge } from 'shared/ui/Badge';
import Select from 'shared/ui/Select';
import ViewerSubscription from './ViewerSubscription';
import Icon from 'shared/ui/Icon';
import { displayName, RecordForm, SearchField, StateBadge } from '../components/AdminUi';
import { viewerActivityDemo } from '../data/viewerActivityDemo';
import './ViewerDetailsDrawer.css';

const sections = [
  ['profile', 'Overview', 'profile'],
  ['watchlist', 'Watchlist', 'bookmark', 'Saved', 'No titles saved to the watchlist.'],
  ['downloads', 'Downloads', 'download', 'Downloaded', 'No downloads recorded.'],
  ['watchHistory', 'Watch history', 'clock', 'Watched', 'No watch history recorded.'],
];

function safeDate(value) {
  return value && Number.isFinite(Date.parse(value)) ? dateLabel(value) : 'Not recorded';
}

function progressFor(item) {
  return typeof item.progress === 'number' && Number.isFinite(item.progress)
    ? Math.max(0, Math.min(100, Math.round(item.progress))) : null;
}

function ActivityList({ group, entries, titles, onRemove }) {
  const [key, label, icon, dateWord, empty] = group;
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('newest');
  const [status, setStatus] = useState('all');
  const isHistory = key === 'watchHistory';
  const titleFor = item => titles.get(item.titleId)?.name || item.title || 'Title unavailable';
  const filtered = (entries || []).filter(item => {
    const progress = progressFor(item);
    return titleFor(item).toLowerCase().includes(query.trim().toLowerCase()) &&
      (status === 'all' || (status === 'completed' && progress === 100) ||
       (status === 'started' && progress != null && progress < 100));
  }).sort((a, b) => {
    if (sort === 'title') return titleFor(a).localeCompare(titleFor(b));
    const first = Date.parse(a.date), second = Date.parse(b.date);
    if (!Number.isFinite(first)) return Number.isFinite(second) ? 1 : 0;
    if (!Number.isFinite(second)) return -1;
    return sort === 'oldest' ? first - second : second - first;
  });
  return <section aria-label={label} className="viewer-activity-section">
    <div className="viewer-section-heading"><h3>{label}</h3>{entries && <Badge>{entries.length} {entries.length === 1 ? 'title' : 'titles'}</Badge>}</div>
    {!!entries?.length && <div className="viewer-activity-controls">
      <SearchField label={'Search ' + label.toLowerCase()} placeholder="Search titles" value={query} onChange={setQuery} />
      <div className="viewer-activity-selects">
        <Select aria-label={'Sort ' + label.toLowerCase()} value={sort} onChange={event => setSort(event.target.value)}>
          <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="title">Title A-Z</option>
        </Select>
        {isHistory && <Select aria-label="Filter playback status" value={status} onChange={event => setStatus(event.target.value)}>
          <option value="all">All playback</option><option value="started">In progress</option><option value="completed">Completed</option>
        </Select>}
      </div>
    </div>}
    {!entries ? <p className="viewer-empty">Viewer activity isn’t connected for this account.</p> : !entries.length
      ? <p className="viewer-empty">{empty}</p>
      : !filtered.length ? <div className="viewer-empty">No titles match your filters. <button className="text-button" type="button" onClick={() => { setQuery(''); setStatus('all'); }}>Clear filters</button></div>
      : <ul className="viewer-activity-list">{filtered.map((item, index) => {
        const title = titles.get(item.titleId);
        const progress = progressFor(item);
        return <li key={item.id || [item.titleId, item.date, index].join(':')}>
          <span className="viewer-title-poster" aria-hidden="true"><Icon name={icon} size={16} />
            {title?.assets?.poster && <AssetImage asset={title.assets.poster} alt="" />}
          </span>
          <div className="viewer-title-details">
            <strong>{titleFor(item)}</strong>
            <small>{[title?.type, dateWord + ' ' + safeDate(item.date)].filter(Boolean).join(' · ')}</small>
            {isHistory && progress !== null && <div className="viewer-progress">
              <progress value={progress} max={100} aria-label="Playback progress" />
              <span>{progress === 100 ? 'Completed' : progress + '%'}</span>
            </div>}
          </div>
          {onRemove && item.id && <button className="icon-button" type="button" title="Remove entry"
            aria-label={'Remove ' + titleFor(item)} onClick={() => onRemove({ id: item.id, title: titleFor(item), section: key })}>
            <Icon name="trash" size={16} />
          </button>}
        </li>;
      })}</ul>}
  </section>;
}

export default function ViewerDetailsDrawer({ account, data, titles, commit, onEdit, onClose, live = false }) {
  const dialog = useRef(null);
  const heading = useRef(null);
  const body = useRef(null);
  const headingId = useId();
  const [section, setSection] = useState('profile');
  const [removal, setRemoval] = useState(null);
  const provided = data.viewerActivity && Object.hasOwn(data.viewerActivity, account.id) ? data.viewerActivity[account.id] : null;
  const entriesFor = key => {
    // Live viewers: activity is not connected yet (null), never the demo fixtures.
    const entries = provided?.[key] ?? (isDemo && !live ? viewerActivityDemo[account.id]?.[key] ?? [] : null);
    return Array.isArray(entries) ? entries.filter(entry => entry && (entry.titleId || entry.title)) : null;
  };
  const titleById = new Map(titles.map(title => [title.id, title]));
  const group = sections.find(([key]) => key === section);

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

  async function removeEntry() {
    if (await commit('removeDemoViewerActivity', { userId: account.id, section: removal.section, entryId: removal.id }, 'Activity removed.')) {
      setRemoval(null);
      requestAnimationFrame(() => {
        if (document.activeElement === document.body || document.activeElement === dialog.current) {
          dialog.current?.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
        }
      });
    }
  }

  return <>{createPortal(<dialog className="viewer-details-drawer" ref={dialog} aria-labelledby={headingId}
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
          {sections.map(([key, label, icon]) => <button className="choice-button" type="button" key={key}
            aria-label={label} title={label} aria-pressed={section === key} onClick={() => choose(key)}>
            <Icon name={icon} size={18} />
          </button>)}
        </div>
      </div>
      <div ref={body} className="viewer-drawer-body">
        {section === 'profile' ? <>
          <section aria-label="Profile information">
            <h3>Profile information</h3>
            <dl className="viewer-drawer-fields">
              <div><dt>Account ID</dt><dd>{account.accountId || account.id}</dd></div>
              {account.mobile && <div><dt>Mobile</dt><dd>{account.mobile}</dd></div>}
              {live && <div><dt>Last login</dt><dd>{safeDate(account.lastLoginAt)}</dd></div>}
              {live && <div><dt>Push notifications</dt><dd>{account.pushDevices
                ? `${account.pushDevices} ${account.pushDevices === 1 ? 'device' : 'devices'} registered` : 'No device registered'}</dd></div>}
              <div><dt>Joined</dt><dd>{safeDate(account.joined)}</dd></div>
              <div><dt>Preferred language</dt><dd>{account.language || 'Not set'}</dd></div>
            </dl>
          </section>
          <ViewerSubscription accountId={account.id} data={data} details />
        </> : <ActivityList key={section} group={group} entries={entriesFor(section)} titles={titleById}
          onRemove={isDemo && !live ? setRemoval : undefined} />}
      </div>
      <footer className="viewer-drawer-footer">
        <button type="button" className="button secondary" onClick={onClose}>Close</button>
        {onEdit && <button type="button" className="button primary" onClick={onEdit}>Edit user</button>}
      </footer>
    </div>
  </dialog>, document.body)}
    {removal && <RecordForm title="Remove activity entry?" fields={[]} values={{}} onClose={() => setRemoval(null)}
      onSubmit={removeEntry} submitText="Remove entry" submitTone="action-danger">
      <p className="op-wide">Remove <strong>{removal.title}</strong> from {account.name}'s {group[1].toLowerCase()} in this local demo.
        {removal.section === 'downloads' && ' No files on the viewer\'s device will be deleted.'}</p>
    </RecordForm>}
  </>;
}
