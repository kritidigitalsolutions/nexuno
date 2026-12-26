import { useState } from 'react';
import { dateLabel, dateTimeLabel, money } from 'shared/lib/formatters';
import { Badge } from 'shared/ui/Badge';
import DetailsDrawer, { Details } from 'shared/ui/DetailsDrawer';
import Icon from 'shared/ui/Icon';
import RowActions, { ActionButton } from 'shared/ui/RowActions';
import Select from 'shared/ui/Select';
import { displayName, Header, matches, RecordTable, SearchField, StatBar } from '../components/AdminUi';
import { BackendAccess, useBackendRecords } from '../components/BackendAccess';
import ConfirmDialog from '../components/ConfirmDialog';
import { clearActivity, loadAllActivity, markActivityRead, removeActivity } from '../activityRepository';
import './Notifications.css';

const none = { items: [], total: 0, unreadCount: 0 };
const tones = {
  'New user': 'violet', 'Sign-in': 'sky', 'Payment received': 'active', 'Test payment': 'neutral', 'Subscription': 'mint',
  'Payment failed': 'rose', 'Plan expired': 'warning', 'Support request': 'orange',
};
const TypeBadge = ({ type }) => <Badge tone={tones[type] ?? 'neutral'}>{type}</Badge>;

/** The plan, amount and expiry of an event, where it has them. */
const facts = item => [
  [item.plan, item.amount > 0 && money.format(item.amount)].filter(Boolean).join(' / '),
  item.expiresAt ? 'Expires ' + dateLabel(item.expiresAt) : item.paymentMethod?.toUpperCase(),
].filter(Boolean);
const personOf = item => ({ name: item.accountName || 'Viewer', email: item.email || item.mobile, avatarUrl: item.avatarUrl });

function EventDetails({ item, actions, onClose }) {
  return <DetailsDrawer title={item.title} description={dateTimeLabel(item.at)} onClose={onClose} actions={actions}
    identity={<>{displayName(personOf(item))}<TypeBadge type={item.type} /></>}>
    <p className="drawer-text">{item.message}</p>
    <Details title="Event" fields={[
      ['Type', item.type],
      ['Occurred', dateTimeLabel(item.at)],
      ['Plan', item.plan || undefined],
      ['Amount', item.amount > 0 ? money.format(item.amount) : undefined],
      ['Payment method', item.paymentMethod?.toUpperCase() || undefined],
      ['Plan runs until', item.expiresAt ? dateLabel(item.expiresAt) : undefined],
      [item.type === 'Support request' ? 'Request status' : 'Reference', item.reference || undefined],
    ]} />
    <Details title="Account" fields={[['Name', item.accountName], ['Email', item.email], ['Mobile', item.mobile]]} />
  </DetailsDrawer>;
}

/** What happened in the app in the last 90 days, with this admin's own read marks. */
export default function Notifications({ run, onActivityChange }) {
  const backend = useBackendRecords(loadAllActivity, none);
  const { data: { items, unreadCount }, setData, refresh, ready } = backend;
  const [type, setType] = useState('');
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [clearing, setClearing] = useState(false);
  const selected = items.find(item => item.id === selectedId);
  const today = new Date();
  const since = new Date(today.getFullYear(), today.getMonth(), today.getDate() - Number(period) + 1).getTime();
  const rows = items.filter(item => (!type || (type === 'unread' ? !item.read : type === item.type)) && (!period || Date.parse(item.at) >= since)
    && matches(query, [item.title, item.message, item.type, item.accountName, item.email, item.mobile, item.reference, ...facts(item)]));

  const change = (work, message) => run(async () => {
    await work();
    onActivityChange();
  }, message);
  const showAsRead = ids => setData(current => {
    const next = current.items.map(item => !ids || ids.includes(item.id) ? { ...item, read: true } : item);
    return { ...current, items: next, unreadCount: ids ? next.filter(item => !item.read).length : 0 };
  });
  function view(item) {
    setSelectedId(item.id);
    if (item.read) return;
    // Opening an entry reads it; a failure only leaves it unread.
    showAsRead([item.id]);
    markActivityRead([item.id]).then(onActivityChange).catch(() => {});
  }
  const remove = item => change(async () => {
    await removeActivity(item.id);
    await refresh();
    setSelectedId(null);
  }, 'Removed from the list.');

  return <>
    <Header title="Notifications" description="New accounts, sign-ins, plans, payments and support requests of the last 90 days." />
    <BackendAccess backend={backend} label="notifications" />
    {ready && <>
      <StatBar items={[['Unread', unreadCount, 'bell'], ['New users', items.filter(item => item.type === 'New user').length, 'people'],
        ['Payments', items.filter(item => item.type === 'Payment received').length, 'trend']]} />
      <RecordTable title="Admin activity" className="notification-table" rows={rows}
        description={<span aria-live="polite">{rows.length} of {items.length} events</span>}
        empty={items.length ? 'No events match your filters.' : 'No events yet.'}
        filters={<div className="op-filters notification-filters">
          <SearchField label="Search admin activity" placeholder="Search name, email, or plan" value={query} onChange={setQuery} />
          <Select aria-label="Filter event type" value={type} onChange={event => setType(event.target.value)}>
            <option value="">All event types</option><option value="unread">Unread only</option>{Object.keys(tones).map(label => <option key={label}>{label}</option>)}
          </Select>
          <Select aria-label="Filter date range" value={period} onChange={event => setPeriod(event.target.value)}>
            <option value="">All dates</option><option value="1">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option>
          </Select>
          <button type="button" className="button secondary action-compact" disabled={!unreadCount}
            onClick={() => change(async () => { await markActivityRead(); showAsRead(); }, 'Everything is marked as read.')}><Icon name="check" size={14} />Mark all as read</button>
          <button type="button" className="button action-danger action-compact" disabled={!items.length} onClick={() => setClearing(true)}><Icon name="trash" size={14} />Clear</button>
        </div>}
        columns={[
          ['Event', item => <div className="notification-event"><strong className={item.read ? undefined : 'notification-unread'}>{item.title}{!item.read && <span className="sr-only"> (unread)</span>}</strong>
            <small className="notification-mobile">{[item.accountName || item.email, ...facts(item)].filter(Boolean).join(' / ')}</small>
            <span className="notification-mobile"><TypeBadge type={item.type} /></span>
          </div>],
          ['Account', item => displayName(personOf(item)), 'notification-account-cell'],
          ['Type', item => <TypeBadge type={item.type} />, 'notification-type-cell'],
          ['Details', item => { const [main, secondary] = facts(item); return <div className="notification-event">
            <span>{main || '—'}</span>{secondary && <small>{secondary}</small>}</div>; }, 'notification-context-cell'],
          ['Date / time', item => dateTimeLabel(item.at), 'notification-date-cell'],
        ]}
        renderActions={item => <RowActions name={item.title} onView={() => view(item)}>
          {!item.read && <ActionButton label={'Mark as read: ' + item.title} title="Mark as read" icon="check"
            onClick={() => change(async () => { await markActivityRead([item.id]); showAsRead([item.id]); }, 'Marked as read.')} />}
          <ActionButton label={'Remove from the list: ' + item.title} title="Remove from the list" icon="trash" onClick={() => remove(item)} />
        </RowActions>} />
    </>}
    {selected && <EventDetails item={selected} onClose={() => setSelectedId(null)}
      actions={<button type="button" className="button action-danger" onClick={() => remove(selected)}>Remove from the list</button>} />}
    {clearing && <ConfirmDialog title="Clear the whole list?" name={items.length + (items.length === 1 ? ' event' : ' events')} confirmText="Clear list" onClose={() => setClearing(false)}
      onConfirm={() => change(async () => { await clearActivity(); setData(none); }, 'The list has been cleared.')}>
      Only your list is emptied. No account, payment or support request is deleted.
    </ConfirmDialog>}
  </>;
}
