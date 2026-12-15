import { useState } from 'react';
import { PlanBadge } from 'shared/ui/Badge';
import Icon from 'shared/ui/Icon';
import Select from 'shared/ui/Select';
import { dateLabel } from 'shared/lib/formatters';
import { displayName, Filters, RecordForm, RecordTable, StateBadge } from '../components/AdminUi';
import './UserAccounts.css';

const formatDate = value => value && Number.isFinite(Date.parse(value)) ? dateLabel(value) : 'Not recorded';

export default function SubscribedAccounts({ data, rows, query, onSearch, filter, onFilter, states, onEdit }) {
  const [planFilter, setPlanFilter] = useState('');
  const [viewId, setViewId] = useState(null);
  const users = new Map(data.users.map(user => [user.id, user]));
  const plans = new Map(data.plans.map(plan => [plan.id, plan.name]));
  const planName = row => plans.get(row.plan) || row.planName || 'Unavailable';
  const visibleRows = planFilter ? rows.filter(row => row.plan === planFilter) : rows;
  const view = viewId == null ? null : data.subscriptions.find(row => row.id === viewId);
  const columns = [
    ['Subscriber', row => <div className="user-account-name">{displayName(users.get(row.user), { showEmail: false })}
      <span className="user-mobile-status"><StateBadge state={row.state} /></span>
      <span className="user-mobile-plan"><PlanBadge label={planName(row)} /></span></div>],
    ['Email', row => users.get(row.user)?.email || 'Not set', 'user-column-email'],
    ['Plan', row => <PlanBadge label={planName(row)} />, 'user-column-plan'],
    ['Status', row => <StateBadge state={row.state} />, 'user-column-status'],
    ['Plan expiry', row => formatDate(row.expiresAt), 'user-column-detail user-joined'],
    ['Renewal date', row => formatDate(row.renewal), 'user-column-detail user-joined'],
  ];
  const summary = view && [
    ['Subscriber', users.get(view.user)?.name || view.userName || 'Unknown user'],
    ['Email', users.get(view.user)?.email || 'Not set'],
    ['Plan', <PlanBadge label={planName(view)} />],
    ['Status', <StateBadge state={view.state} />],
    [view.state === 'Pending' ? 'Assigned on' : 'Subscribed on', formatDate(view.subscribedAt)],
    ['Plan expiry', formatDate(view.expiresAt)], ['Renewal date', formatDate(view.renewal)],
  ];
  return <>
    <RecordTable title="Subscription directory" className="user-accounts subscribed-accounts" rows={visibleRows} columns={columns}
      description={<span aria-live="polite">{visibleRows.length === data.subscriptions.length ? visibleRows.length : visibleRows.length + ' of ' + data.subscriptions.length} {data.subscriptions.length === 1 ? 'record' : 'records'}</span>}
      empty={data.subscriptions.length ? 'No subscriptions match your filters.' : 'No subscriptions yet.'}
      filters={<div className="subscribed-filters">
        <Filters query={query} onSearch={onSearch} filter={filter} onFilter={onFilter} states={states}
          searchLabel="Search subscriptions" placeholder="Search subscribers" statusLabel="Filter subscription status" allLabel="All statuses" />
        <Select className="op-select" aria-label="Filter subscription plan" value={planFilter} onChange={event => setPlanFilter(event.target.value)}>
          <option value="">All plans</option>{data.plans.map(plan => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
        </Select>
      </div>}
      renderActions={row => <div className="row-actions user-account-actions" role="group" aria-label={'Subscription actions for ' + (row.name || row.id)}>
        <button type="button" className="icon-button" aria-label={'View subscription for ' + (row.name || row.id)} title="View subscription" onClick={() => setViewId(row.id)}><Icon name="eye" size={16} /></button>
        {onEdit && <button type="button" className="icon-button" aria-label={'Edit subscription for ' + (row.name || row.id)} title="Edit subscription" onClick={() => onEdit(row)}><Icon name="edit" size={16} /></button>}
      </div>} />
    {view && <RecordForm title="Subscription details" variant="drawer" values={{}} fields={[]} readOnly onClose={() => setViewId(null)}>
      <dl className="viewer-drawer-fields op-wide">{summary.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </RecordForm>}
  </>;
}
