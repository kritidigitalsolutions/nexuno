import { isDemo } from 'shared/api/client';
import { useState } from 'react';
import { useDraft, displayName, stateColumn, matches, Header, StatBar, RecordForm, RecordTable, Filters, counts } from '../components/AdminUi';
import { dateLabel, money, today } from 'shared/lib/formatters';
import { preferenceLanguages } from '../managementModel';

export default function Directory({ data, commit, subscriptions = false }) {
  const editor = useDraft();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [error, setError] = useState('');
  const states = subscriptions ? ['Active', 'Pending', 'Expired', 'Canceled'] : ['Active', 'Suspended'];
  const group = subscriptions ? 'subscriptions' : 'users';
  const byUser = Object.fromEntries(data.users.map(user => [user.id, user]));
  const byPlan = Object.fromEntries(data.plans.map(plan => [plan.id, plan]));
  const rows = data[group].filter(row => (filter === 'All' || row.state === filter) &&
    matches(query, subscriptions ? [byUser[row.user]?.name, byUser[row.user]?.email, byPlan[row.plan]?.name] : [row.name, row.email, row.language]))
    .map(row => subscriptions ? { ...row, name: byUser[row.user]?.name } : row);
  const columns = subscriptions ? [
    ['Subscriber', row => displayName(byUser[row.user])], ['Plan', row => byPlan[row.plan]?.name || 'Unavailable'],
    stateColumn, ['Renewal date', row => dateLabel(row.renewal)], ['Auto-renew', row => row.autoRenew ? 'On' : 'Off'],
  ] : [
    ['Account', displayName], ['Language', row => row.language], stateColumn, ['Joined', row => dateLabel(row.joined)],
    ['Membership', row => {
      const membership = data.subscriptions.find(item => item.user === row.id && item.state === 'Active');
      return membership ? byPlan[membership.plan]?.name || 'Active' : 'Free account';
    }],
  ];

  function open(row) { setError(''); editor.open(row); }
  async function save(values) {
    const email = values.email?.trim().toLowerCase();
    if (!subscriptions && (!values.name.trim() || data.users.some(user => user.id !== values.id && user.email.toLowerCase() === email))) {
      setError('Enter a name and an email address that is unique in the directory.');
      return;
    }
    if (subscriptions && ['Active', 'Pending'].includes(values.state)) {
      const current = data.subscriptions.some(item => item.id !== values.id && item.user === values.user && ['Active', 'Pending'].includes(item.state));
      if (current) { setError('This user already has an active or pending subscription. Edit that record to change plans.'); return; }
      if (byUser[values.user]?.state !== 'Active' || byPlan[values.plan]?.state !== 'Active') {
        setError('An active subscription needs an active user and plan.'); return;
      }
    }
    const record = subscriptions ? { ...values, name: undefined } : { ...values, email, name: values.name.trim(), joined: values.joined || today() };
    if (await commit(group, record)) editor.close();
  }

  const userOptions = data.users.map(user => [user.id, user.name]);
  const planOptions = data.plans.map(plan => [plan.id, `${plan.name} · ${money.format(plan.amount)}`]);
  const fields = subscriptions ? [
    ['user', 'User', [['', 'Choose a user'], ...userOptions], true], ['plan', 'Plan', [['', 'Choose a plan'], ...planOptions], true],
    ['state', 'Status', states, true], ['renewal', 'Renewal date', 'date', true], ['autoRenew', 'Auto-renew', 'checkbox'],
  ] : [
    ['name', 'Full name', 'text', true], ['email', 'Email address', 'email', true],
    ['language', 'Preferred language', preferenceLanguages, true], ['state', 'Account status', states, true],
  ];
  return <>
    <Header title={subscriptions ? 'Subscribed Users' : 'Users'} description={subscriptions ? 'Review plan assignments, renewal dates, and membership status.' : (isDemo ? 'Find viewer accounts and manage their demo account status.' : 'Find viewer accounts and manage their account status.')}
      action={subscriptions ? 'Add subscription' : 'Add user'} onAction={() => open(subscriptions ? { user: '', plan: '', state: 'Pending', renewal: '', autoRenew: false } : { name: '', email: '', language: 'Hindi', state: 'Active' })} />
    <StatBar items={[[subscriptions ? 'Subscriptions' : 'Accounts', data[group].length], ['Active', counts(data[group], 'Active')], [subscriptions ? 'Pending' : 'Suspended', counts(data[group], subscriptions ? 'Pending' : 'Suspended')]]} />
    {error && <p className="editor-feedback" role="alert">{error}</p>}
    {editor.draft && <RecordForm title={`${editor.draft.id ? 'Edit' : 'Add'} ${subscriptions ? 'subscription' : 'user'}`}
      fields={fields} values={editor.draft} onChange={editor.change} onClose={() => { editor.close(); setError(''); }} onSubmit={save} />}
    <RecordTable title={subscriptions ? 'Subscription directory' : 'Viewer accounts'} rows={rows} columns={columns}
      filters={<Filters query={query} onSearch={setQuery} filter={filter} onFilter={setFilter} states={states} />}
      onEdit={open} />
  </>;
}
