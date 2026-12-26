import { useState } from 'react';
import { dateLabel, dateTimeLabel } from 'shared/lib/formatters';
import { withoutRecord, withRecord } from 'shared/lib/records';
import { Badge } from 'shared/ui/Badge';
import DetailsDrawer, { Details, DetailsText, RecordList } from 'shared/ui/DetailsDrawer';
import RowActions, { ActionButton, StateSwitch } from 'shared/ui/RowActions';
import { Header, matches, PanelHead, RecordForm, RecordTable, SearchField, StateBadge } from '../components/AdminUi';
import { BackendAccess, useBackendRecords } from '../components/BackendAccess';
import ConfirmDialog from '../components/ConfirmDialog';
import { deleteNotification, loadPushNotifications, pushOutcome, resendPush, saveNotification, setNotificationState } from '../notificationRepository';
import { notificationTypes } from '../managementModel';
import { pushPath, pushRecordsPath } from './notificationRoutes';
import './Notifications.css';

const blank = { name: '', message: '', type: 'New Releases', audience: 'All users', contentId: '', state: 'Published' };
const initial = { notifications: [], configured: false, titles: [] };

function fieldsFor(titles, editing) {
  return [
    ['name', 'Notification title', 'text', true, { maxLength: 120 }],
    ['type', 'Category', notificationTypes, true, { help: 'Viewers who turned this category off in the app get no push.' }],
    ['audience', 'Recipient group', ['All users', 'Subscribers'], true],
    ['contentId', 'Opens title', [['', 'No title (opens Notifications)'], ...titles.map(title => [title.id, title.name])]],
    ['state', 'Delivery', [['Published', editing?.state === 'Published' ? 'Published' : 'Send push now'], ['Draft', 'Save as draft']], true],
    ['message', 'Message', 'textarea', true, { maxLength: 500, rows: 4 }],
  ];
}

function PushDetails({ row, title, onEdit, onClose }) {
  const { push } = row;
  return <DetailsDrawer title={row.name} description="Push notification" onClose={onClose}
    actions={<button type="button" className="button primary" onClick={onEdit}>Edit notification</button>}>
    <div className="drawer-badges"><StateBadge state={row.state} /><Badge>{row.type}</Badge><Badge>{row.audience}</Badge></div>
    <DetailsText title="Message" text={row.message} />
    {title ? <RecordList title="Opens this title" icon="film" count={0} records={[{
      id: title.id, name: title.name, image: (title.assets?.thumbnail || title.assets?.poster)?.url || '',
      lines: [[title.type, title.genre, title.rating].filter(Boolean).join(' · ')], badge: <StateBadge state={title.status} />,
    }]} /> : <Details title="When tapped" fields={[['Opens', 'The Notifications screen of the app']]} />}
    <Details title="Delivery" fields={[
      ['Result of the last push', pushOutcome(row)],
      ['Sent at', push?.sentAt ? dateTimeLabel(push.sentAt) : 'Never'],
      ['Recipients', push ? `${push.users} ${push.users === 1 ? 'user' : 'users'}, ${push.tokens} ${push.tokens === 1 ? 'device' : 'devices'}` : undefined],
      ['Delivered', push?.successCount],
      ['Failed', push?.failureCount],
      ['Old devices removed', push?.removedTokens || undefined],
    ]} />
    <Details title="Record" fields={[
      ['Published', row.publishedAt ? dateTimeLabel(row.publishedAt) : 'Not published'],
      ['Created', dateTimeLabel(row.createdAt)],
      ['Last changed', dateTimeLabel(row.updatedAt)],
    ]} />
  </DetailsDrawer>;
}

export default function PushNotifications({ run, notificationPath, onNotificationRoute }) {
  const records = notificationPath === pushRecordsPath;
  const backend = useBackendRecords(loadPushNotifications, initial);
  const { notifications, configured, titles } = backend.data;
  const [draft, setDraft] = useState(blank);
  const [query, setQuery] = useState('');
  const [action, setAction] = useState(null);
  const editing = draft.id ? notifications.find(row => row.id === draft.id) : null;
  const selected = action && notifications.find(row => row.id === action.id);
  const visible = notifications.filter(row => matches(query, [row.name, row.message, row.type, row.audience, row.state, pushOutcome(row)]));
  const open = (kind, row) => () => setAction({ kind, id: row.id });
  const close = () => setAction(null);

  const keep = saved => {
    backend.setData(current => ({ ...current, notifications: withRecord(current.notifications, saved) }));
    return saved;
  };
  const published = saved => saved.push ? `Published. Push: ${pushOutcome(saved)}.` : 'Published in the app.';
  const setState = (row, state) => run(async () => keep(await setNotificationState(row.id, state)),
    saved => state === 'Draft' ? `${row.name} is hidden from the app.` : row.push ? `${row.name} is shown in the app again.` : published(saved));

  function edit(row) {
    setAction(null);
    setDraft({ ...blank, ...row, contentId: row.contentId || '' });
    onNotificationRoute(pushPath);
  }
  async function save(values) {
    const firstSend = values.state === 'Published' && editing?.state !== 'Published';
    if (await run(async () => keep(await saveNotification(values)), saved => firstSend ? published(saved)
      : values.state === 'Draft' ? 'Draft saved. Nothing was sent.' : 'Changes saved. The push was not sent again.')) {
      setDraft(blank);
      onNotificationRoute(pushRecordsPath);
    }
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
      {records ? <RecordTable title="Push records" rows={visible}
        empty={notifications.length ? 'No records match your search.' : 'No notifications yet.'}
        description={`${visible.length} of ${notifications.length} notifications`}
        filters={<SearchField label="Search push records" placeholder="Search push records" value={query} onChange={setQuery} />}
        columns={[
          ['Message', row => <div className="notification-event"><strong>{row.name}</strong><small>{row.message}</small></div>],
          ['Recipients', row => <div className="notification-event"><span>{row.audience}</span><small>{row.type}</small></div>],
          ['In the app', row => <StateSwitch on={row.state === 'Published'} label={`Show ${row.name} in the app`} title={row.state === 'Published' ? 'Unpublish' : 'Publish'}
            onChange={on => on && !row.push ? setAction({ kind: 'send', id: row.id }) : setState(row, on ? 'Published' : 'Draft')}><StateBadge state={row.state} /></StateSwitch>],
          ['Push', row => pushOutcome(row)],
          ['Date', row => dateLabel(row.publishedAt || row.updatedAt)],
        ]}
        renderActions={row => <RowActions name={row.name} onView={open('view', row)} onEdit={() => edit(row)} onDelete={open('delete', row)}>
          {row.state === 'Published' && configured && <ActionButton label={'Send push again: ' + row.name} title="Send push again" icon="push" onClick={open('resend', row)} />}
        </RowActions>} />
      : <div className="push-control">
        <div className="push-compose"><RecordForm title={draft.id ? 'Edit notification' : 'Compose push notification'}
          fields={fieldsFor(titles, editing)} values={draft} onChange={(key, value) => setDraft(old => ({ ...old, [key]: value }))}
          onSubmit={save} submitText={sendsNow ? 'Send push' : draft.state === 'Draft' ? 'Save draft' : 'Save changes'}>
          {draft.id && <button type="button" className="button secondary op-wide" onClick={() => setDraft(blank)}>New notification</button>}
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
    {selected && action.kind === 'view' && <PushDetails row={selected} title={titles.find(title => title.id === selected.contentId)} onEdit={() => edit(selected)} onClose={close} />}
    {selected && action.kind === 'send' && <ConfirmDialog title="Publish this notification?" name={selected.name} detail={selected.audience} confirmText="Publish" tone="primary"
      onClose={close} onConfirm={() => setState(selected, 'Published')}>
      {configured ? 'It appears in the app and a push goes to the recipients’ devices now.' : 'It appears in the app. No push goes out until Firebase is set up.'}
    </ConfirmDialog>}
    {selected && action.kind === 'resend' && <ConfirmDialog title="Send the push again?" name={selected.name} detail={selected.audience} confirmText="Send push" tone="primary"
      onClose={close} onConfirm={() => run(async () => keep(await resendPush(selected.id)), saved => `${saved.name}: ${pushOutcome(saved)}.`)}>
      Viewers who already received it get it a second time.
    </ConfirmDialog>}
    {selected && action.kind === 'delete' && <ConfirmDialog title="Delete notification" name={selected.name} confirmText="Delete notification" onClose={close}
      onConfirm={() => run(async () => {
        await deleteNotification(selected.id);
        backend.setData(current => ({ ...current, notifications: withoutRecord(current.notifications, selected.id) }));
        if (draft.id === selected.id) setDraft(blank);
      }, `${selected.name} was deleted.`)}>
      It disappears from the app&apos;s Notifications screen. A push already delivered stays on devices.
    </ConfirmDialog>}
  </>;
}
