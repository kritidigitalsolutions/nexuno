import { isDemo } from 'shared/api/client';
import { useState } from 'react';
import { useDraft, matches, Header, StatBar, RecordForm, counts } from '../components/AdminUi';
import { money, today } from 'shared/lib/formatters';
import { preferenceLanguages } from '../managementModel';
import UserAccounts from './UserAccounts';
import SubscribedAccounts from './SubscribedAccounts';
import ViewerSubscription from './ViewerSubscription';
import ViewerPlanEditor from './ViewerPlanEditor';

/** `live`: viewers from the backend (LiveDirectory) — Block / Unblock only, no local edits. */
export default function Directory({ data, commit, titles = [], subscriptions = false, live = false, status = null }) {
  const editor = useDraft();
  const [planEditor, setPlanEditor] = useState(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [error, setError] = useState('');
  const states = subscriptions ? ['Active', 'Pending', 'Expired', 'Canceled'] : ['Active', 'Suspended'];
  const group = subscriptions ? 'subscriptions' : 'users';
  const byUser = Object.fromEntries(data.users.map(user => [user.id, user]));
  const byPlan = Object.fromEntries(data.plans.map(plan => [plan.id, plan]));
  const rows = data[group].filter(row => (filter === 'All' || row.state === filter) &&
    matches(query, subscriptions ? [byUser[row.user]?.name, byUser[row.user]?.email, byPlan[row.plan]?.name ?? row.planName] : [row.name, row.email, row.mobile, row.accountId, row.language]))
    .map(row => subscriptions ? { ...row, name: byUser[row.user]?.name ?? row.userName } : row);

  function open(row) { setError(''); editor.open(row); }
  async function save(values) {
    const email = values.email?.trim().toLowerCase();
    if (!subscriptions && !values.name.trim()) {
      setError('Enter the viewer\'s full name.');
      return;
    }
    if (!subscriptions && data.users.some(user => user.id !== values.id && user.email?.trim().toLowerCase() === email)) {
      setError('A user with this email already exists. Enter a different email address.');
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
    if (subscriptions) delete record.autoRenew;
    if (await commit(group, record)) editor.close();
  }

  const userOptions = data.users.map(user => [user.id, user.name]);
  const planOptions = data.plans.map(plan => [plan.id, `${plan.name} · ${money.format(plan.amount)}`]);
  const fields = subscriptions ? [
    ['user', 'User', [['', 'Choose a user'], ...userOptions], true], ['plan', 'Plan', [['', 'Choose a plan'], ...planOptions], true],
    ['state', 'Status', states, true], ['renewal', 'Renewal date', 'date', true],
  ] : [
    ['name', 'Full name', 'text', true, { autoComplete: 'off', placeholder: 'e.g. Anaya Sharma' }],
    ['email', 'Email address', 'email', true, { autoComplete: 'off', placeholder: 'name@example.com' }],
    ['language', 'Preferred language', preferenceLanguages, true], ['state', 'Account status', states, true],
  ];
  return <>
    <Header title={subscriptions ? 'Subscribed Users' : 'Users'} description={subscriptions ? 'Review plan assignments, renewal dates, and subscription status.' : (isDemo && !live ? 'Manage viewer profiles, subscriptions, and demo account access.' : 'Find viewer accounts and manage their account status.')}
    />
    <StatBar items={[[subscriptions ? 'Subscriptions' : 'Accounts', data[group].length, subscriptions ? 'member' : 'people'], ['Active', counts(data[group], 'Active'), 'check'], [subscriptions ? 'Pending' : 'Suspended', counts(data[group], subscriptions ? 'Pending' : 'Suspended'), subscriptions ? 'clock' : 'close']]} />
    {status}
    {error && !editor.draft && <p className="editor-feedback" role="alert">{error}</p>}
    {editor.draft && <RecordForm title={subscriptions ? (editor.draft.id ? 'Edit subscription' : 'Add subscription') : 'Edit user'}
      variant="drawer"
      description={subscriptions ? undefined : 'Update profile details and account access.'}
      fields={fields} values={editor.draft} onChange={(key, value) => { setError(''); editor.change(key, value); }}
      onClose={() => { editor.close(); setError(''); }} error={error} onSubmit={save}>
      {!subscriptions && <ViewerSubscription accountId={editor.draft.id} data={data}
        onManage={isDemo ? subscription => setPlanEditor({ subscription }) : undefined} />}
    </RecordForm>}
    {isDemo && !subscriptions && editor.draft && planEditor && <ViewerPlanEditor account={editor.draft} data={data}
      subscription={planEditor.subscription} commit={commit} onClose={() => setPlanEditor(null)} />}
    {subscriptions ? <SubscribedAccounts data={data} rows={rows} query={query} onSearch={setQuery}
      filter={filter} onFilter={setFilter} states={states} onEdit={live ? undefined : open} /> : <UserAccounts titles={titles} data={data} rows={rows} query={query} onSearch={setQuery} filter={filter} onFilter={setFilter} onEdit={live ? undefined : open} commit={commit} live={live} />}
  </>;
}
