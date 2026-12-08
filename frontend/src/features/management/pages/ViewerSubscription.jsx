import { PlanBadge } from 'shared/ui/Badge';
import { dateLabel, money } from 'shared/lib/formatters';
import { StateBadge } from '../components/AdminUi';
import './ViewerSubscription.css';

function recordedDate(value) {
  return value && Number.isFinite(Date.parse(value)) ? dateLabel(value) : null;
}

export default function ViewerSubscription({ accountId, data, onManage, details = false }) {
  const records = data.subscriptions.filter(item => item.user === accountId);
  const subscription = records.find(item => item.state === 'Active') ?? records.find(item => item.state === 'Pending');
  const plan = subscription && data.plans.find(item => item.id === subscription.plan);
  const start = recordedDate(subscription?.subscribedAt);
  const expiry = recordedDate(subscription?.expiresAt);
  if (details) {
    const renewal = recordedDate(subscription?.renewal);
    const rate = plan?.amount != null && plan.amount !== '' && Number.isFinite(Number(plan.amount)) ? money.format(Number(plan.amount)) : null;
    const fields = subscription ? [
      [subscription.state === 'Pending' ? 'Assigned on' : 'Subscribed on', start || 'Not recorded'],
      ['Plan expiry', expiry || 'Not recorded'],
      ['Renewal date', renewal || 'Not scheduled'],
      ['Price', rate && (rate + (plan.cycle === 'Yearly' ? ' / year' : plan.cycle === 'Monthly' ? ' / month' : ''))],
    ].filter(([, value]) => value != null && value !== '') : [];
    return <section className="viewer-subscription-detail" aria-label="Subscription details">
      <div className="viewer-section-heading"><h3>Subscription</h3>{subscription && <StateBadge state={subscription.state} />}</div>
      <PlanBadge label={plan?.name || (subscription ? 'Plan unavailable' : 'No Plan')} />
      {fields.length > 0 && <dl className="viewer-drawer-fields">{fields.map(([label, value]) =>
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
    </section>;
  }
  return <section className="viewer-subscription op-wide" aria-label="Subscription details">
    <div className="viewer-subscription-summary">
      <h3>Current plan</h3>
      <PlanBadge label={plan?.name || (subscription ? 'Plan unavailable' : 'No Plan')} />
      {subscription?.state === 'Pending' && <span className="viewer-subscription-muted">Pending</span>}
    </div>
    {onManage && <button className="button secondary" type="button" onClick={() => onManage(subscription ?? null)}>{subscription ? 'Change plan' : 'Assign plan'}</button>}
    {(start || expiry) && <dl className="viewer-subscription-data">
      {start && <div><dt>{subscription.state === 'Pending' ? 'Assigned on' : 'Subscribed on'}</dt><dd>{start}</dd></div>}
      {expiry && <div><dt>Plan expiry</dt><dd>{expiry}</dd></div>}
    </dl>}
  </section>;
}
