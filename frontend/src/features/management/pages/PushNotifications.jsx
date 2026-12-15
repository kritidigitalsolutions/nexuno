import { useState } from 'react';
import Icon from 'shared/ui/Icon';
import { Header, RecordForm, RecordTable, PanelHead, StateBadge, SearchField, matches } from '../components/AdminUi';
import { BackendAccess, useBackendRecords } from '../components/BackendAccess';
import { dateLabel } from 'shared/lib/formatters';
import { pushPath, pushRecordsPath } from './notificationRoutes';
import { deleteNotification, loadPushNotifications, pushOutcome, resendPush, saveNotification } from '../notificationRepository';
import './Notifications.css';

const types = ['New Releases', 'Episodes', 'Subscriptions', 'Offers', 'Continue Watching'];
const blank = { name: '', message: '', type: 'New Releases', audience: 'All users', contentId: '', state: 'Published' };
const initial = { notifications: [], configured: false, titles: [] };

function fieldsFor(titles, editing) {
  return [
    ['name', 'Notification title', 'text', true, { maxLength: 120 }],
    ['type', 'Category', types, true, { help: 'Viewers who turned this category off in the app get no push.' }],
    ['audience', 'Recipient group', ['All users', 'Subscribers'], true],
    ['contentId', 'Opens title', [['', 'No title (opens Notifications)'], ...titles.map(title => [title.id, title.name])]],
    ['state', 'Delivery', [['Published', editing?.state === 'Published' ? 'Published' : 'Send push now'], ['Draft', 'Save as draft']], true],
    ['message', 'Message', 'textarea', true, { maxLength: 500, rows: 4 }],
  ];
}

const when = row => {
  const value = row.publishedAt || row.updated;
  return value && Number.isFinite(Date.parse(value)) ? dateLabel(value) : 'Not recorded';
};

export default function PushNotifications({ notificationPath, onNotificationRoute }) {
  const records = notificationPath === pushRecordsPath;
  const backend = useBackendRecords(loadPushNotifications, initial);
  const { notifications, configured, titles } = backend.data;
  const [draft, setDraft] = useState(blank);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [removing, setRemoving] = useState(null);
  const editing = draft.id ? notifications.find(row => row.id === draft.id) : null;
  const visible = notifications.filter(row => matches(query, [row.name, row.message, row.type, row.audience, row.state, pushOutcome(row)]));

  function failed(issue, fallback) {
    if (issue.status === 401) { backend.requireSignIn(); return; }
    setError(issue.message || fallback);
  }
  function replace(saved) {
    backend.setData(current => ({ ...current, notifications: [saved, ...current.notifications.filter(row => row.id !== saved.id)] }));
  }
  function edit(row) {
    setDraft({ ...blank, ...row, contentId: row.contentId || '' });
    setError(''); setNotice(''); onNotificationRoute(pushPath);
  }

  async function save(values) {
    try {
      const firstSend = values.state === 'Published' && editing?.state !== 'Published';
      const saved = await saveNotification(values);
      replace(saved);
      setDraft(blank); setError('');
      setNotice(firstSend ? (saved.push ? `Published. Push: ${pushOutcome(saved)}.` : 'Published in the app.')
        : values.state === 'Draft' ? 'Draft saved. Nothing was sent.' : 'Changes saved. The push was not sent again.');
      onNotificationRoute(pushRecordsPath);
    } catch (issue) { failed(issue, 'The notification could not be saved.'); }
  }
  async function resend(row) {
    try {
      const saved = await resendPush(row.id);
      replace(saved); setError('');
      setNotice(`${saved.name}: ${pushOutcome(saved)}.`);
    } catch (issue) { failed(issue, 'The push could not be sent.'); }
  }
  async function remove() {
    try {
      await deleteNotification(removing.id);
      backend.setData(current => ({ ...current, notifications: current.notifications.filter(row => row.id !== removing.id) }));
      if (draft.id === removing.id) setDraft(blank);
      setNotice(`${removing.name} was deleted.`); setError(''); setRemoving(null);
    } catch (issue) { failed(issue, 'The notification could not be deleted.'); }
  }

  const sendsNow = draft.state === 'Published' && editing?.state !== 'Published';
  return <>
    <Header title="Push Notifications" description="Send messages to viewer devices and the app's Notifications screen." />
    <nav className="op-segments push-tabs" aria-label="Push notification sections">
      {[[pushPath, 'Push Notification Control'], [pushRecordsPath, 'Push Notification Records']].map(([path, label]) =>
        <a key={path} href={path} className="choice-button" aria-current={notificationPath === path ? 'page' : undefined}
          onClick={event => {
            if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
            event.preventDefault(); onNotificationRoute(path);
          }}>{label}</a>)}
    </nav>
    <BackendAccess backend={backend} label="push notifications" />
    {backend.ready && <>
      {!configured && <p className="op-info" role="note">Firebase is not set up on the server (FIREBASE_SERVICE_ACCOUNT_PATH in backend/.env). Published notifications still appear in the app, but no push is sent.</p>}
      {notice && <p className="op-note" role="status">{notice}</p>}
      {error && !removing && <p className="editor-feedback" role="alert">{error}</p>}
      {records ? <RecordTable title="Push records" rows={visible}
        empty={notifications.length ? 'No records match your search.' : 'No notifications yet.'}
        description={`${visible.length} of ${notifications.length} notifications`}
        filters={<SearchField label="Search push records" placeholder="Search push records" value={query} onChange={setQuery} />}
        columns={[
          ['Message', row => <div className="notification-event"><strong>{row.name}</strong><small>{row.message}</small></div>],
          ['Recipients', row => <div className="notification-event"><span>{row.audience}</span><small>{row.type}</small></div>],
          ['Status', row => <StateBadge state={row.state} />],
          ['Push', row => pushOutcome(row)],
          ['Date', row => when(row)],
        ]}
        renderActions={row => <div className="row-actions">
          <button type="button" className="icon-button" aria-label={'Edit ' + row.name} title="Edit" onClick={() => edit(row)}><Icon name="edit" size={16} /></button>
          {row.state === 'Published' && configured && <button type="button" className="icon-button" aria-label={'Send push again: ' + row.name}
            title="Send push again" onClick={() => resend(row)}><Icon name="push" size={16} /></button>}
          <button type="button" className="icon-button" aria-label={'Delete ' + row.name} title="Delete" onClick={() => { setError(''); setRemoving(row); }}><Icon name="trash" size={16} /></button>
        </div>} />
      : <div className="push-control">
        <div className="push-compose"><RecordForm title={draft.id ? 'Edit notification' : 'Compose push notification'}
          fields={fieldsFor(titles, editing)} values={draft} onChange={(key, value) => { setError(''); setDraft(old => ({ ...old, [key]: value })); }}
          onSubmit={save} submitText={sendsNow ? 'Send push' : draft.state === 'Draft' ? 'Save draft' : 'Save changes'}>
          {draft.id && <button type="button" className="button secondary op-wide" onClick={() => { setDraft(blank); setError(''); }}>New notification</button>}
        </RecordForm></div>
        <section className="panel op-section push-preview" aria-label="Device preview">
          <PanelHead title="Device preview" description={draft.audience + ' · ' + draft.type} />
          <strong>{draft.name || 'Notification title'}</strong><p>{draft.message || 'Your message will appear here.'}</p>
          <p className="op-info">{sendsNow
            ? (configured ? 'Sending publishes it in the app and pushes it to the recipients\' devices.' : 'Sending publishes it in the app. No push goes out until Firebase is set up.')
            : draft.state === 'Draft' ? 'Drafts are not shown in the app and send no push.' : 'Saving changes does not send the push again. Use "Send push again" in Records.'}</p>
        </section>
      </div>}
    </>}
    {removing && <RecordForm title="Delete notification" fields={[]} values={{}} error={error}
      description={`Delete ${removing.name}? It disappears from the app's Notifications screen. A push already delivered stays on devices.`}
      submitText="Delete notification" submitTone="action-danger" onSubmit={remove} onClose={() => { setRemoving(null); setError(''); }} />}
  </>;
}
