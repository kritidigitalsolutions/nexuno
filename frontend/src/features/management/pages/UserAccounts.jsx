import { useRef, useState } from 'react';
import { PlanBadge } from 'shared/ui/Badge';
import RowActions, { ActionButton } from 'shared/ui/RowActions';
import { dateLabel } from 'shared/lib/formatters';
import { displayName, Filters, RecordTable, StateBadge } from '../components/AdminUi';
import ConfirmDialog from '../components/ConfirmDialog';
import ViewerDetailsDrawer from './ViewerDetailsDrawer';
import ViewerEditor from './ViewerEditor';
import './UserAccounts.css';

export default function UserAccounts({ data, actions, rows, query, onSearch, filter, onFilter }) {
  const [action, setAction] = useState(null);
  const panelTitle = useRef(null);
  const plans = new Map(data.plans.map(plan => [plan.id, plan.name]));
  const memberships = new Map();
  for (const subscription of data.subscriptions) {
    if (subscription.state === 'Active' && !memberships.has(subscription.user)) {
      memberships.set(subscription.user, plans.get(subscription.plan) || subscription.planName || 'Active plan');
    }
  }
  const planFor = id => memberships.get(id) || 'No Plan';
  const account = action && data.users.find(user => user.id === action.id);
  const accessVerb = account?.state === 'Suspended' ? 'Unblock' : 'Block';
  const open = (kind, user) => () => setAction({ kind, id: user.id });
  // The row of a deleted account cannot take the focus back.
  function close() {
    setAction(null);
    requestAnimationFrame(() => {
      if (!document.querySelector('dialog[open]') && document.activeElement === document.body) panelTitle.current?.focus();
    });
  }

  const columns = [
    ['Account', user => <div className="user-account-name">{displayName(user, { showEmail: false })}<span className="user-mobile-status"><StateBadge state={user.state} /></span><small className="user-mobile-plan">{planFor(user.id)}</small></div>],
    ['Email', user => user.email || user.mobile || 'Not set', 'user-column-email'],
    ['Subscription', user => <PlanBadge label={planFor(user.id)} />, 'user-column-plan'],
    ['Status', user => <StateBadge state={user.state} />, 'user-column-status'],
    ['Language', user => user.language || 'Not set', 'user-column-detail'],
    ['Joined', user => dateLabel(user.joined), 'user-column-detail user-joined'],
  ];
  const renderActions = user => <RowActions name={user.name} onView={open('view', user)} onEdit={open('edit', user)} onDelete={open('delete', user)}>
    {user.state === 'Suspended' ? <ActionButton label={'Unblock ' + user.name} title="Unblock" icon="check" onClick={open('access', user)} />
      : <ActionButton label={'Block ' + user.name} title="Block" icon="ban" onClick={open('access', user)} />}
  </RowActions>;

  return <>
    <RecordTable title="Viewer accounts" titleRef={panelTitle} className="user-accounts"
      columns={columns} rows={rows} renderActions={renderActions}
      description={<span aria-live="polite">{rows.length === data.totalUsers ? rows.length : rows.length + ' of ' + data.totalUsers} {data.totalUsers === 1 ? 'account' : 'accounts'}</span>}
      filters={<Filters query={query} onSearch={onSearch} filter={filter} onFilter={onFilter} states={['Active', 'Suspended']}
        searchLabel="Search viewer accounts" placeholder="Search users" statusLabel="Filter account status" allLabel="All statuses" />}
      empty={data.users.length ? 'No accounts match your search or status filter.' : 'No viewer accounts yet.'} />

    {account && action.kind === 'view' && <ViewerDetailsDrawer key={account.id} account={account} data={data}
      onEdit={open('edit', account)} onClose={close} />}
    {account && action.kind === 'edit' && <ViewerEditor key={account.id} account={account} data={data} actions={actions} onClose={close} />}
    {account && action.kind === 'delete' && <ConfirmDialog title="Delete viewer account?" name={account.name} detail={account.email || account.mobile}
      confirmText="Delete account" onClose={close} onConfirm={() => actions.deleteUser(account.id)}>
      This permanently deletes the account with its profiles, watchlist and watch history, and signs the user out everywhere. An active plan is cancelled without a refund. Payment records and the sign-in history are kept.
    </ConfirmDialog>}
    {account && action.kind === 'access' && <ConfirmDialog title={accessVerb + ' viewer account?'} name={account.name} detail={account.email || account.mobile}
      confirmText={accessVerb + ' account'} tone={accessVerb === 'Block' ? 'action-danger' : 'primary'} onClose={close}
      onConfirm={() => actions.editUser(account.id, { state: accessVerb === 'Block' ? 'Suspended' : 'Active' }, `Viewer account ${accessVerb.toLowerCase()}ed.`)}>
      {accessVerb === 'Block' ? 'The user is signed out everywhere and cannot sign in until you unblock the account. The plan does not change.'
        : 'The user can sign in again. The plan does not change.'}
    </ConfirmDialog>}
  </>;
}
