import { useState } from 'react';
import { counts, Header, matches, StatBar } from '../components/AdminUi';
import PlanAssignment from './PlanAssignment';
import SubscribedAccounts from './SubscribedAccounts';
import UserAccounts from './UserAccounts';

/** Users or Subscribed Users with their totals, search and status filter. */
export default function Directory({ data, actions, subscriptions = false }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [assigning, setAssigning] = useState(false);
  const records = data[subscriptions ? 'subscriptions' : 'users'];
  const rows = records.filter(row => (filter === 'All' || row.state === filter) &&
    matches(query, subscriptions ? [row.userName, row.userEmail, row.userMobile, row.planName, row.invoiceNumber, row.paymentId]
      : [row.name, row.email, row.mobile, row.accountId, row.language]));
  const directory = { data, actions, rows, query, onSearch: setQuery, filter, onFilter: setFilter };

  if (subscriptions) return <>
    <Header title="Subscribed Users" description="Give, change, extend and cancel plans." action="Give a plan" onAction={() => setAssigning(true)} />
    <StatBar items={[['Subscriptions', records.length, 'member'], ['Active', counts(records, 'Active'), 'check'], ['Pending', counts(records, 'Pending'), 'clock']]} />
    <SubscribedAccounts {...directory} states={['Active', 'Pending', 'Expired', 'Canceled', 'Failed']} />
    {assigning && <PlanAssignment data={data} onAssign={actions.assignPlan} onClose={() => setAssigning(false)} />}
  </>;
  return <>
    <Header title="Users" description="View, edit, block and delete viewer accounts." />
    <StatBar items={[['Accounts', data.totalUsers, 'people'], ['Active', counts(records, 'Active'), 'check'], ['Suspended', counts(records, 'Suspended'), 'close']]} />
    <UserAccounts {...directory} />
  </>;
}
