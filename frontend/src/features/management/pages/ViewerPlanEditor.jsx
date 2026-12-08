import { useState } from 'react';
import { money } from 'shared/lib/formatters';
import { RecordForm } from '../components/AdminUi';

export default function ViewerPlanEditor({ account, data, subscription, commit, onClose }) {
  const [planId, setPlanId] = useState('');
  const plans = data.plans.filter(plan => plan.state === 'Active' && plan.id !== subscription?.plan);
  const options = plans.map(plan => [plan.id, plan.name + ' (' + money.format(plan.amount) + ' / ' + (plan.cycle === 'Yearly' ? 'year' : 'month') + ')']);
  const fields = [['plan', 'Plan', [['', 'Choose a plan'], ...options], true]];
  async function save() {
    if (await commit('changeDemoViewerPlan', { userId: account.id, planId, expectedSubscriptionId: subscription?.id ?? null }, 'Viewer plan saved.')) onClose();
  }
  return <RecordForm title={subscription ? 'Change plan' : 'Assign plan'}
    description={'For ' + account.name + '. The new plan period starts today. No charge or refund is made in this demo.'}
    fields={fields} values={{ plan: planId }} onChange={(_, value) => setPlanId(value)}
    onClose={onClose} onSubmit={save} submitText="Save plan">
    {!options.length && <p className="op-wide">No other active plans are available.</p>}
  </RecordForm>;
}
