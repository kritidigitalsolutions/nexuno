import { useState } from 'react';
import { Header, RecordForm, RecordTable, PanelHead, StateBadge, SearchField, matches } from '../components/AdminUi';
import { dateLabel } from 'shared/lib/formatters';
import { pushPath, pushRecordsPath } from './notificationRoutes';
import { readDrafts, saveDrafts } from './AdditionalPages';
import './Notifications.css';

const empty = { name: '', message: '', audience: 'All users', platform: 'All platforms', state: 'Draft' };
const fields = [
  ['name', 'Notification title', 'text', true, { maxLength: 80 }],
  ['audience', 'Recipient group', ['All users', 'Subscribers', 'Non-subscribers'], true],
  ['platform', 'Platform', ['All platforms', 'Android', 'iOS'], true],
  ['state', 'Draft status', ['Draft', 'Ready for review'], true],
  ['message', 'Message', 'textarea', true, { maxLength: 320, rows: 4 }],
];

export default function PushNotifications({ notificationPath, onNotificationRoute }) {
  const records = notificationPath === pushRecordsPath;
  const [rows, setRows] = useState(() => { const saved = readDrafts().pushDrafts; return Array.isArray(saved) ? saved : []; });
  const [draft, setDraft] = useState(empty);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  function edit(row) { setDraft(row); setError(''); setNotice(''); onNotificationRoute(pushPath); }
  const visible = rows.filter(row => matches(query, [row.name, row.audience, row.platform, row.state]));
  function save(values) {
    const name = values.name.trim(), message = values.message.trim();
    if (!name || !message) { setError('Enter a title and a message.'); return; }
    const entry = { ...values, name, message, id: values.id || crypto.randomUUID(), updated: new Date().toISOString() };
    const next = [entry, ...rows.filter(row => row.id !== entry.id)];
    try {
      saveDrafts('pushDrafts', next); setRows(next); setDraft(empty); setError('');
      setNotice('Draft saved in this browser.'); onNotificationRoute(pushRecordsPath);
    } catch { setError('This browser could not save the draft.'); }
  }
  return <>
    <Header title="Push Notifications" description="Prepare outbound messages for viewer devices." />
    <nav className="op-segments push-tabs" aria-label="Push notification sections">
      {[[pushPath, 'Push Notification Control'], [pushRecordsPath, 'Push Notification Records']].map(([path, label]) =>
        <a key={path} href={path} className="choice-button" aria-current={notificationPath === path ? 'page' : undefined}
          onClick={event => {
            if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
            event.preventDefault(); onNotificationRoute(path);
          }}>{label}</a>)}
    </nav>
    {notice && <p className="op-note" role="status">{notice}</p>}
    {records ? <RecordTable title="Push records" rows={visible} onEdit={edit} empty={rows.length ? 'No records match your search.' : 'No push drafts yet.'}
      description="Saved drafts only. No messages have been sent."
      filters={<SearchField label="Search push records" placeholder="Search push records" value={query} onChange={setQuery} />}
      columns={[
        ['Message', row => <strong>{row.name}</strong>], ['Recipients', row => row.audience], ['Platform', row => row.platform],
        ['Status', row => <StateBadge state={row.state} />],
        ['Updated', row => row.updated && Number.isFinite(Date.parse(row.updated)) ? dateLabel(row.updated) : 'Not recorded'],
      ]} />
    : <div className="push-control">
      <div className="push-compose"><RecordForm title={draft.id ? 'Edit push draft' : 'Compose push notification'}
        fields={fields} values={draft} onChange={(key, value) => { setError(''); setDraft(old => ({ ...old, [key]: value })); }}
        onSubmit={save} error={error} submitText="Save draft" />
      </div>
      <section className="panel op-section push-preview" aria-label="Device preview">
        <PanelHead title="Device preview" description={draft.audience + ' · ' + draft.platform} />
        <strong>{draft.name || 'Notification title'}</strong><p>{draft.message || 'Your message will appear here.'}</p>
        <p className="op-info">Push delivery is not connected. Saving a draft does not notify anyone.</p>
        <button className="button primary" type="button" disabled>Send push</button>
      </section>
    </div>}
  </>;
}
