import { useRef, useState } from 'react';
import { PlanBadge } from 'shared/ui/Badge';
import { dateLabel } from 'shared/lib/formatters';
import Icon from 'shared/ui/Icon';
import { displayName, Filters, RecordForm, RecordTable, StateBadge } from '../components/AdminUi';
import ViewerDetailsDrawer from './ViewerDetailsDrawer';
import ViewerEditor from './ViewerEditor';
import './UserAccounts.css';

function AccountAction({ label, icon, onClick }) {
  return <button className="icon-button" type="button" aria-label={label} title={label} onClick={onClick}>
    <Icon name={icon} size={16} />
  </button>;
}

export default function UserAccounts({ data, rows, query, onSearch, filter, onFilter, commit, onSignIn }) {
  const [action, setAction] = useState(null);
  const panelTitle = useRef(null);
  const plans = new Map(data.plans.map(plan => [plan.id, plan.name]));
  const memberships = new Map();
  for (const subscription of data.subscriptions) {
    if (subscription.state === 'Active' && !memberships.has(subscription.user)) {
      memberships.set(subscription.user, plans.get(subscription.plan) || 'Active plan');
    }
  }
  const planFor = id => memberships.get(id) || 'No Plan';
  const account = action && data.users.find(user => user.id === action.id);
  const accessVerb = account?.state === 'Suspended' ? 'Unblock' : 'Block';
  const isDelete = action?.kind === 'delete';
  const close = () => setAction(null);

  async function confirm() {
    const state = accessVerb === 'Block' ? 'Suspended' : 'Active';
    const changed = isDelete
      ? await commit('delete', { id: account.id }, 'Viewer account deleted.')
      : await commit('edit', { id: account.id, changes: { state } }, accessVerb === 'Block' ? 'Viewer account blocked.' : 'Viewer account unblocked.');
    if (changed) {
      close();
      requestAnimationFrame(() => {
        if (!document.querySelector('.record-dialog[open]') && document.activeElement === document.body) panelTitle.current?.focus();
      });
    }
  }

  const columns = [
    ['Account', user => <div className="user-account-name">{displayName(user, { showEmail: false })}<span className="user-mobile-status"><StateBadge state={user.state} /></span><small className="user-mobile-plan">{planFor(user.id)}</small></div>],
    ['Email', user => user.email || user.mobile || 'Not set', 'user-column-email'],
    ['Subscription', user => <PlanBadge label={planFor(user.id)} />, 'user-column-plan'],
    ['Status', user => <StateBadge state={user.state} />, 'user-column-status'],
    ['Language', user => user.language || 'Not set', 'user-column-detail'],
    ['Joined', user => dateLabel(user.joined), 'user-column-detail user-joined'],
  ];
  function renderActions(user) {
    const verb = user.state === 'Suspended' ? 'Unblock' : 'Block';
    return <div className="row-actions user-account-actions" role="group" aria-label={'Actions for ' + user.name}>
      <AccountAction label={'View ' + user.name} icon="eye" onClick={() => setAction({ kind: 'view', id: user.id })} />
      <AccountAction label={'Edit ' + user.name} icon="edit" onClick={() => setAction({ kind: 'edit', id: user.id })} />
      <AccountAction label={verb + ' ' + user.name} icon={verb === 'Block' ? 'ban' : 'check'} onClick={() => setAction({ kind: 'access', id: user.id })} />
      <AccountAction label={'Delete ' + user.name} icon="trash" onClick={() => setAction({ kind: 'delete', id: user.id })} />
    </div>;
  }

  return <>
    <RecordTable title="Viewer accounts" titleRef={panelTitle} className="user-accounts"
      columns={columns} rows={rows} renderActions={renderActions}
      description={<span aria-live="polite">{rows.length === data.users.length ? rows.length : rows.length + ' of ' + data.users.length} {data.users.length === 1 ? 'account' : 'accounts'}</span>}
      filters={<Filters query={query} onSearch={onSearch} filter={filter} onFilter={onFilter} states={['Active', 'Suspended']}
        searchLabel="Search viewer accounts" placeholder="Search users" statusLabel="Filter account status" allLabel="All statuses" />}
      empty={data.users.length ? 'No accounts match your search or status filter.' : 'No viewer accounts yet.'} />

    {account && action.kind === 'view' && <ViewerDetailsDrawer key={account.id} account={account} data={data}
      onEdit={() => setAction({ kind: 'edit', id: account.id })} onClose={close} onSignIn={onSignIn} />}
    {account && action.kind === 'edit' && <ViewerEditor key={account.id} account={account} data={data}
      commit={commit} onClose={close} onSignIn={onSignIn} />}
    {account && ['access', 'delete'].includes(action.kind) && <RecordForm key={action.kind + account.id}
      title={isDelete ? 'Delete viewer account?' : accessVerb + ' viewer account?'}
      fields={[]} values={{}} onClose={close} onSubmit={confirm}
      submitText={isDelete ? 'Delete account' : accessVerb + ' account'}
      submitTone={isDelete || accessVerb === 'Block' ? 'action-danger' : 'primary'}>
      <div className="op-wide user-account-confirm">
        <strong>{account.name}</strong><span>{account.email || account.mobile}</span>
        <p>{isDelete
          ? 'This permanently deletes the account with its profiles, watchlist and watch history, and signs the user out everywhere. An active plan is cancelled without a refund. Payment records and the sign-in history are kept.'
          : accessVerb === 'Block' ? 'The user is signed out everywhere and cannot sign in until you unblock the account. The plan does not change.'
          : 'The user can sign in again. The plan does not change.'}</p>
      </div>
    </RecordForm>}
  </>;
}
