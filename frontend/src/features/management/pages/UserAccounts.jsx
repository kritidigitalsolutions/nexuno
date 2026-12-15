import { useRef, useState } from 'react';
import { isDemo } from 'shared/api/client';
import { PlanBadge } from 'shared/ui/Badge';
import { dateLabel } from 'shared/lib/formatters';
import Icon from 'shared/ui/Icon';
import { displayName, Filters, RecordForm, RecordTable, StateBadge } from '../components/AdminUi';
import ViewerDetailsDrawer from './ViewerDetailsDrawer';
import './UserAccounts.css';

function AccountAction({ label, icon, onClick }) {
  return <button className="icon-button" type="button" aria-label={label} title={label} onClick={onClick}>
    <Icon name={icon} size={16} />
  </button>;
}

export default function UserAccounts({ data, rows, query, onSearch, filter, onFilter, onEdit, commit, titles, live = false }) {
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
  const isView = action?.kind === 'view';
  const linkedCount = isDelete ? data.subscriptions.filter(item => item.user === account?.id).length : 0;
  const close = () => setAction(null);

  async function confirm() {
    const state = accessVerb === 'Block' ? 'Suspended' : 'Active';
    const changed = isDelete
      ? await commit('deleteDemoUser', { id: account.id }, 'Viewer account deleted.')
      : await commit('users', { ...account, state }, accessVerb === 'Block' ? 'Viewer account blocked.' : 'Viewer account unblocked.');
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
      {onEdit && <AccountAction label={'Edit ' + user.name} icon="edit" onClick={() => onEdit(user)} />}
      <AccountAction label={verb + ' ' + user.name} icon={verb === 'Block' ? 'ban' : 'check'} onClick={() => setAction({ kind: 'access', id: user.id })} />
      {isDemo && !live && <AccountAction label={'Delete ' + user.name} icon="trash" onClick={() => setAction({ kind: 'delete', id: user.id })} />}
    </div>;
  }

  return <>
    <RecordTable title="Viewer accounts" titleRef={panelTitle} className="user-accounts"
      columns={columns} rows={rows} renderActions={renderActions}
      description={<span aria-live="polite">{rows.length === data.users.length ? rows.length : rows.length + ' of ' + data.users.length} {data.users.length === 1 ? 'account' : 'accounts'}</span>}
      filters={<Filters query={query} onSearch={onSearch} filter={filter} onFilter={onFilter} states={['Active', 'Suspended']}
        searchLabel="Search viewer accounts" placeholder="Search users" statusLabel="Filter account status" allLabel="All statuses" />}
      empty={data.users.length ? 'No accounts match your search or status filter.' : 'No viewer accounts yet.'} />

    {account && isView && <ViewerDetailsDrawer key={account.id} account={account} data={data} titles={titles} live={live}
      commit={commit} onEdit={onEdit ? () => { close(); onEdit(account); } : undefined} onClose={close} />}
    {account && !isView && <RecordForm key={action.kind + account.id}
      title={isDelete ? 'Delete viewer account?' : accessVerb + ' viewer account?'}
      fields={[]} values={{}} onClose={close} onSubmit={confirm}
      submitText={isDelete ? 'Delete account' : accessVerb + ' account'}
      submitTone={isDelete || accessVerb === 'Block' ? 'action-danger' : 'primary'}>
      <div className="op-wide user-account-confirm">
        <strong>{account.name}</strong><span>{account.email || account.mobile}</span>
        <p>{isDelete
          ? 'This permanently removes the account from the local demo' + (linkedCount ? ' along with ' + linkedCount + ' linked subscription ' + (linkedCount === 1 ? 'record.' : 'records.') : '.') + ' Payment history is kept.'
          : 'Account status will change to ' + (accessVerb === 'Block' ? 'Suspended' : 'Active') + '. Subscription records will not change.'}</p>
      </div>
    </RecordForm>}
  </>;
}
