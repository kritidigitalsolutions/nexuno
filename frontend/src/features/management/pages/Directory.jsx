import { useState } from 'react';
import { matches, Header, StatBar, counts } from '../components/AdminUi';
import UserAccounts from './UserAccounts';
import SubscribedAccounts from './SubscribedAccounts';

/** Users or Subscribed Users with their totals, search and status filter. */
export default function Directory({ data, commit, subscriptions = false, status = null, onSignIn }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const group = subscriptions ? 'subscriptions' : 'users';
  const byUser = Object.fromEntries(data.users.map(user => [user.id, user]));
  const byPlan = Object.fromEntries(data.plans.map(plan => [plan.id, plan]));
  const rows = data[group].filter(row => (filter === 'All' || row.state === filter) &&
    matches(query, subscriptions ? [byUser[row.user]?.name, byUser[row.user]?.email, byPlan[row.plan]?.name ?? row.planName] : [row.name, row.email, row.mobile, row.accountId, row.language]))
    .map(row => subscriptions ? { ...row, name: byUser[row.user]?.name ?? row.userName } : row);
  const directory = { data, rows, query, onSearch: setQuery, filter, onFilter: setFilter };

  return <>
    <Header title={subscriptions ? 'Subscribed Users' : 'Users'}
      description={subscriptions ? 'Review plan assignments, renewal dates, and subscription status.' : 'View, edit, block and delete viewer accounts.'} />
    <StatBar items={[[subscriptions ? 'Subscriptions' : 'Accounts', data[group].length, subscriptions ? 'member' : 'people'], ['Active', counts(data[group], 'Active'), 'check'], [subscriptions ? 'Pending' : 'Suspended', counts(data[group], subscriptions ? 'Pending' : 'Suspended'), subscriptions ? 'clock' : 'close']]} />
    {status}
    {subscriptions ? <SubscribedAccounts {...directory} states={['Active', 'Pending', 'Expired', 'Canceled']} />
      : <UserAccounts {...directory} commit={commit} onSignIn={onSignIn} />}
  </>;
}
