import { useState } from 'react';
import { PlanBadge } from 'shared/ui/Badge';
import DetailsDrawer, { Details } from 'shared/ui/DetailsDrawer';
import RowActions, { ActionButton } from 'shared/ui/RowActions';
import Select from 'shared/ui/Select';
import { dateLabel, dateTimeLabel, money, today } from 'shared/lib/formatters';
import { displayName, Filters, RecordForm, RecordTable, StateBadge } from '../components/AdminUi';
import ConfirmDialog from '../components/ConfirmDialog';
import PlanAssignment from './PlanAssignment';
import './UserAccounts.css';

const day = value => value ? dateLabel(value) : 'Not recorded';
const gateways = { razorpay: 'Razorpay', dev: 'Test payment (no money moved)', manual: 'Given from the Studio, no payment' };
/** Plans that were paid or given: they can run until another day or start again. */
const wasActive = row => ['Active', 'Expired', 'Canceled'].includes(row.state);

/** Changes the last day; for an ended plan this starts it again. */
function ExpiryEditor({ row, person, onSave, onClose }) {
  const [expiresAt, setExpiresAt] = useState(row.state === 'Active' ? row.expiresAt ?? '' : '');
  const starting = row.state !== 'Active';
  async function save() {
    const changes = starting ? { state: 'Active', expiresAt } : { expiresAt };
    if (await onSave(row.id, changes, starting ? 'Plan started again.' : 'Plan expiry saved.')) onClose();
  }
  return <RecordForm title={starting ? 'Start this plan again' : 'Change plan expiry'}
    description={`${row.planName} for ${person.name}.` + (starting ? ' No payment is taken, and another active plan of this user is cancelled.' : '')}
    fields={[['expiresAt', 'Plan runs until', 'date', true, { min: today(), help: 'Until the end of this day, Indian time.' }]]}
    values={{ expiresAt }} onChange={(_, value) => setExpiresAt(value)} onClose={onClose} onSubmit={save}
    submitText={starting ? 'Start plan' : 'Save expiry'} />;
}

function SubscriptionDetails({ row, person, plan, onClose, actions }) {
  return <DetailsDrawer title="Subscription details" description={row.invoiceNumber ? 'Invoice ' + row.invoiceNumber : undefined}
    identity={<>{displayName(person)}<StateBadge state={row.state} /></>} onClose={onClose} actions={actions}>
    <Details title="Plan" fields={[
      ['Plan', <PlanBadge label={row.planName || 'Unavailable'} />],
      ['Billing', row.cycle],
      ['Started on', day(row.subscribedAt)],
      ['Runs until', row.endsAt ? dateTimeLabel(row.endsAt) : 'Not started'],
      ['Cancelled on', row.cancelledAt ? dateTimeLabel(row.cancelledAt) : undefined],
      ['Quality', plan?.quality],
      ['Screens at a time', plan?.screens],
      ['Registered devices', plan?.devices],
    ]} />
    <Details title="Payment" fields={[
      ['Paid with', gateways[row.paymentGateway] ?? row.paymentGateway],
      ...(row.granted ? [] : [
        ['Method', row.paymentMethod?.toUpperCase()],
        ['Plan price', money.format(row.amount)],
        ['Tax', money.format(row.taxAmount)],
        ['Total', money.format(row.totalAmount)],
        ['Paid at', row.paidAt ? dateTimeLabel(row.paidAt) : 'Not paid'],
        ['UPI ID', row.upiId || undefined],
        ['Order ID', row.orderId],
        ['Payment ID', row.paymentId],
        ['Invoice', row.invoiceNumber],
      ]),
      ['Record created', dateTimeLabel(row.createdAt)],
    ]} />
    <Details title="Account" fields={[['Account ID', row.accountId], ['Mobile', row.userMobile], ['Email', row.userEmail]]} />
  </DetailsDrawer>;
}

export default function SubscribedAccounts({ data, actions, rows, query, onSearch, filter, onFilter, states }) {
  const [planFilter, setPlanFilter] = useState('');
  const [action, setAction] = useState(null);
  const visibleRows = planFilter ? rows.filter(row => row.plan === planFilter) : rows;
  const row = action && data.subscriptions.find(item => item.id === action.id);
  const users = new Map(data.users.map(user => [user.id, user]));
  /** `userName` is null once the account is deleted; its payments stay. */
  const personOf = item => ({ id: item.user, name: item.userName === null ? 'Deleted account' : item.userName || 'Unnamed user', email: item.userEmail || item.userMobile, avatarUrl: item.userAvatarUrl });
  const open = (kind, item) => () => setAction({ kind, id: item.id });
  const close = () => setAction(null);

  const columns = [
    ['Subscriber', item => <div className="user-account-name">{displayName(personOf(item), { showEmail: false })}
      <span className="user-mobile-status"><StateBadge state={item.state} /></span>
      <span className="user-mobile-plan"><PlanBadge label={item.planName || 'Unavailable'} /></span></div>],
    ['Contact', item => item.userEmail || item.userMobile || 'Not set', 'user-column-email'],
    ['Plan', item => <PlanBadge label={item.planName || 'Unavailable'} />, 'user-column-plan'],
    ['Status', item => <StateBadge state={item.state} />, 'user-column-status'],
    ['Paid', item => item.granted ? 'Given' : money.format(item.totalAmount), 'user-column-detail user-joined'],
    ['Plan expiry', item => day(item.expiresAt), 'user-column-detail user-joined'],
  ];
  const renderActions = item => {
    const { name } = personOf(item);
    const active = item.state === 'Active';
    return <RowActions name={`${name}'s ${item.planName}`} onView={open('view', item)} onDelete={active ? undefined : open('delete', item)}>
      {wasActive(item) && item.userName !== null && (active
        ? <ActionButton label={'Change expiry for ' + name} title="Change expiry" icon="calendar" onClick={open('expiry', item)} />
        : <ActionButton label={'Start again for ' + name} title="Start this plan again" icon="play" onClick={open('expiry', item)} />)}
      {active && item.userName !== null && <ActionButton label={'Change plan for ' + name} title="Change plan" icon="layers" onClick={open('plan', item)} />}
      {active && <ActionButton label={'Cancel plan of ' + name} title="Cancel plan" icon="ban" onClick={open('cancel', item)} />}
    </RowActions>;
  };
  const person = row && personOf(row);

  return <>
    <RecordTable title="Subscription directory" className="user-accounts subscribed-accounts" rows={visibleRows} columns={columns} renderActions={renderActions}
      description={<span aria-live="polite">{visibleRows.length === data.subscriptions.length ? visibleRows.length : visibleRows.length + ' of ' + data.subscriptions.length} {data.subscriptions.length === 1 ? 'record' : 'records'}</span>}
      empty={data.subscriptions.length ? 'No subscriptions match your filters.' : 'No subscriptions yet.'}
      filters={<div className="subscribed-filters">
        <Filters query={query} onSearch={onSearch} filter={filter} onFilter={onFilter} states={states}
          searchLabel="Search subscriptions" placeholder="Search subscribers" statusLabel="Filter subscription status" allLabel="All statuses" />
        <Select className="op-select" aria-label="Filter subscription plan" value={planFilter} onChange={event => setPlanFilter(event.target.value)}>
          <option value="">All plans</option>{data.plans.map(plan => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
        </Select>
      </div>} />
    {row && action.kind === 'view' && <SubscriptionDetails row={row} person={person} plan={data.plans.find(plan => plan.id === row.plan)} onClose={close}
      actions={wasActive(row) && row.userName !== null && <button type="button" className="button primary" onClick={open('expiry', row)}>
        {row.state === 'Active' ? 'Change expiry' : 'Start again'}</button>} />}
    {row && action.kind === 'expiry' && <ExpiryEditor row={row} person={person} onSave={actions.editSubscription} onClose={close} />}
    {row && action.kind === 'plan' && <PlanAssignment account={users.get(row.user) ?? person} data={data} onAssign={actions.assignPlan} onClose={close} />}
    {row && action.kind === 'cancel' && <ConfirmDialog title="Cancel this plan?" name={person.name} detail={row.planName} confirmText="Cancel plan" onClose={close}
      onConfirm={() => actions.editSubscription(row.id, { state: 'Canceled' }, 'Plan cancelled.')}>
      The user loses the plan now. No refund is made: refund a payment in the Razorpay dashboard.
    </ConfirmDialog>}
    {row && action.kind === 'delete' && <ConfirmDialog title="Delete this record?" name={person.name} detail={row.planName} confirmText="Delete record" onClose={close}
      onConfirm={() => actions.deleteSubscription(row.id)}>
      {row.paidAt && !row.granted ? 'This is a payment record: keep it if you need it for tax or a dispute. It also leaves the user’s billing list and your revenue. This cannot be undone.'
        : 'The record leaves the list for good. This cannot be undone.'}
    </ConfirmDialog>}
  </>;
}
