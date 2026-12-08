import { useState } from 'react';
import Select from 'shared/ui/Select';
import { Badge } from 'shared/ui/Badge';
import Icon from 'shared/ui/Icon';
import { isDemo } from 'shared/api/client';
import { Header, StatBar, RecordForm, RecordTable, SearchField, matches } from '../components/AdminUi';
import { adminNotifications, eventContext, eventDate, eventTime } from '../adminNotifications';
import './Notifications.css';

const types = ['New user', 'Sign-in', 'Subscription'];
const tones = { 'New user': 'violet', 'Sign-in': 'sky', 'Subscription': 'mint', 'Plan expired': 'warning', 'Payment received': 'active', 'Payment failed': 'rose' };
function TypeBadge({ type }) { return <Badge tone={Object.hasOwn(tones, type) ? tones[type] : 'neutral'}>{type || 'Activity'}</Badge>; }

export default function Notifications({ data }) {
  const [type, setType] = useState('');
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState('');
  const [selected, setSelected] = useState(null);
  const items = adminNotifications(data);
  const categories = [...new Set([...Object.keys(tones), ...items.map(item => item.type).filter(Boolean)])];
  const today = new Date();
  const since = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - Number(period) + 1);
  const rows = items.filter(item => (!type || type === item.type) && (!period || (Date.parse(item.updated) >= since && Date.parse(item.updated) <= today.getTime()))
    && matches(query, [item.name, item.message, item.type, item.accountName, item.email, item.accountId, item.reference, ...eventContext(item)]));
  const connected = isDemo || Array.isArray(data.adminNotifications);
  return <>
    <Header title="Notifications" description="Incoming account, subscription, and payment activity." />
    <StatBar items={types.map((label, index) => [label === 'New user' ? 'New users' : label === 'Sign-in' ? 'Sign-ins' : 'Subscriptions',
      connected ? items.filter(row => row.type === label).length : '—', ['people', 'profile', 'member'][index]])} />
    <RecordTable title="Admin activity" className="notification-table" rows={rows}
      description={<span aria-live="polite">{isDemo && !Array.isArray(data.adminNotifications) && 'Demo activity / '}{rows.length} of {items.length} events</span>}
      empty={!connected ? 'Live admin activity is not connected.' : items.length ? 'No events match your filters.' : 'No events yet.'}
      filters={<div className="op-filters notification-filters">
        <SearchField label="Search admin activity" placeholder="Search name, email, or plan" value={query} onChange={setQuery} />
        <Select aria-label="Filter event type" value={type} onChange={event => setType(event.target.value)}>
          <option value="">All event types</option>{categories.map(label => <option key={label}>{label}</option>)}
        </Select>
        <Select aria-label="Filter date range" value={period} onChange={event => setPeriod(event.target.value)}>
          <option value="">All dates</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option>
        </Select>
      </div>}
      columns={[
        ['Event', item => <div className="notification-event"><strong>{item.label || item.name || item.type || 'Activity'}</strong>
          {(item.accountName || item.email) && <small className="notification-mobile">{item.accountName || item.email}</small>}
          <span className="notification-mobile"><TypeBadge type={item.type} /></span>
          {eventContext(item).length > 0 && <small className="notification-mobile">{eventContext(item).join(' / ')}</small>}
        </div>],
        ['Account', item => <div className="notification-event"><strong>{item.accountName || (item.email ? 'Viewer' : '-')}</strong>
          {item.email && <small>{item.email}</small>}</div>, 'notification-account-cell'],
        ['Type', item => <TypeBadge type={item.type} />, 'notification-type-cell'],
        ['Details', item => { const [main, secondary] = eventContext(item); return <div className="notification-event">
          <span>{main || '-'}</span>{secondary && <small>{secondary}</small>}</div>; }, 'notification-context-cell'],
        ['Date / time', item => <div className="notification-event"><span>{eventDate(item.updated)}</span>
          {eventTime(item.updated) && <small>{eventTime(item.updated)}</small>}</div>, 'notification-date-cell'],
      ]}
      renderActions={item => <div className="row-actions"><button type="button" className="icon-button"
        aria-label={'View details: ' + (item.label || item.name || item.type || 'event') + (item.accountName ? ' / ' + item.accountName : '')}
        title="View event details" onClick={() => setSelected(item)}><Icon name="eye" size={16} /></button></div>} />
    {selected && <RecordForm title={selected.name || selected.type || 'Event details'} description={selected.message} fields={[]}
      variant="drawer" readOnly scrollLabel="Event information" onClose={() => setSelected(null)}>
      <dl className="notification-facts op-wide">{[
        ['Event type', <TypeBadge type={selected.type} />], ['Occurred', [eventDate(selected.updated), eventTime(selected.updated)].filter(Boolean).join(' / ')],
        ['Account', selected.accountName], ['Email', selected.email], ['Account ID', selected.accountId],
        ['Details', eventContext(selected).join(' / ')], ['Reference', selected.reference],
      ].filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </RecordForm>}
  </>;
}
