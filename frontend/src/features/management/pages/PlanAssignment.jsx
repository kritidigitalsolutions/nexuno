import { useState } from 'react';
import { money } from 'shared/lib/formatters';
import { matches, RecordForm } from '../components/AdminUi';

const periodOf = plan => plan.cycle === 'Yearly' ? 'year' : 'month';
/** People listed at once; the search narrows the rest. */
const MAX_CHOICES = 50;

/** Gives a plan now, without a payment. Without `account`, the admin also chooses the user. */
export default function PlanAssignment({ account, data, onAssign, onClose }) {
  const [query, setQuery] = useState('');
  const [values, setValues] = useState({ user: account?.id ?? '', plan: '' });
  const current = data.subscriptions.find(item => item.user === values.user && item.state === 'Active');
  const plans = data.plans.filter(plan => plan.state === 'Active' && plan.id !== current?.plan);
  const people = account ? [] : data.users.filter(user => user.state === 'Active' &&
    (user.id === values.user || matches(query, [user.name, user.email, user.mobile, user.accountId])));
  const fields = [
    ...(account ? [] : [
      ['query', 'Find a user', 'search', false, { placeholder: 'Name, mobile or email', autoComplete: 'off' }],
      ['user', 'User', [['', people.length ? 'Choose a user' : 'No active user matches'], ...people.slice(0, MAX_CHOICES).map(user =>
        [user.id, [user.name, user.mobile || user.email].filter(Boolean).join(' · ')])], true],
    ]),
    ['plan', 'Plan', [['', 'Choose a plan'], ...plans.map(plan => [plan.id, `${plan.name} (${money.format(plan.amount)} / ${periodOf(plan)})`])], true],
  ];
  async function save() {
    if (await onAssign(values.user, values.plan)) onClose();
  }
  return <RecordForm title={current ? 'Change plan' : account ? 'Assign plan' : 'Give a plan'}
    description={(account ? 'For ' + account.name + '. ' : '') + 'The new plan starts now without a payment' + (current ? ' and replaces the current plan. No refund is made.' : '.')}
    fields={fields} values={{ ...values, query }}
    onChange={(key, value) => key === 'query' ? setQuery(value) : setValues(old => ({ ...old, [key]: value }))}
    onClose={onClose} onSubmit={save} submitText="Save plan">
    {!plans.length && <p className="op-wide">No other active plans are available.</p>}
  </RecordForm>;
}
