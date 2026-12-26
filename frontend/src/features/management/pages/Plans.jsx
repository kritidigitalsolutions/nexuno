import { useState } from 'react';
import { dateTimeLabel, money } from 'shared/lib/formatters';
import { withoutRecord, withRecord } from 'shared/lib/records';
import { Badge } from 'shared/ui/Badge';
import DetailsDrawer, { Details, DetailsText } from 'shared/ui/DetailsDrawer';
import Icon from 'shared/ui/Icon';
import RowActions, { StateSwitch } from 'shared/ui/RowActions';
import { counts, Header, StatBar, StateBadge } from '../components/AdminUi';
import { BackendAccess, useBackendRecords } from '../components/BackendAccess';
import ConfirmDialog from '../components/ConfirmDialog';
import { plans as api } from '../managementRepository';
import PlanEditor, { newPlan, planValues } from './PlanEditor';

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const priceOf = plan => <><strong>{money.format(plan.amount)}</strong><span> / {plan.cycle === 'Yearly' ? 'year' : 'month'}</span></>;
const yesNo = value => value ? 'Yes' : 'No';

function PlanName({ plan }) {
  return <div className="plan-card-name">{plan.icon && <Icon name={plan.icon} size={16} />}<h2>{plan.name}</h2>
    {plan.accentColor && <span aria-hidden="true" className="plan-card-accent" style={{ backgroundColor: plan.accentColor }} />}</div>;
}

function PlanDetails({ plan, onEdit, onClose }) {
  return <DetailsDrawer title="Plan details" onClose={onClose} actions={<button type="button" className="button primary" onClick={onEdit}>Edit plan</button>}
    identity={<><PlanName plan={plan} /><StateBadge state={plan.state} /></>}>
    <div className="op-price">{priceOf(plan)}</div>
    <Details title="Price and period" fields={[
      ['Price', `${money.format(plan.amount)} + tax`],
      ['Billing', plan.cycle],
      ['One payment covers', plural(plan.durationDays, 'day')],
      ['Marked as recommended', yesNo(plan.recommended)],
      ['Order in the app', plan.sortOrder],
      ['Accent colour', plan.accentColor || 'Default'],
    ]} />
    <Details title="What viewers get" fields={[
      ['Streaming quality', plan.quality],
      ['Screens at a time', plan.screens],
      ['Registered devices', plan.devices],
      ['Profiles', plan.maxProfiles ?? 5],
      ['Offline downloads', yesNo(plan.downloads)],
      ['Kids profiles', yesNo(plan.kids)],
    ]} />
    <DetailsText title="Description" text={plan.description} />
    <DetailsText title="Feature list" text={plan.features.map(feature => '✓ ' + feature).join('\n')} empty="No extra features listed." />
    <Details title="Usage" fields={[
      ['Active subscribers', plan.activeSubscribers],
      ['Ever subscribed', plan.totalSubscribers],
      ['Created', dateTimeLabel(plan.createdAt)],
      ['Last changed', dateTimeLabel(plan.updatedAt)],
    ]} />
  </DetailsDrawer>;
}

/** Subscriptions: the plans the app and the website sell. */
export default function Plans({ run }) {
  const backend = useBackendRecords(api.list, []);
  const { data: plans, setData, refresh } = backend;
  const [action, setAction] = useState(null);
  const plan = action?.id && plans.find(item => item.id === action.id);
  const open = (kind, item) => () => setAction({ kind, id: item.id });
  const close = () => setAction(null);

  const save = (values, id, message) => run(async () => {
    const saved = await api.save(values, id);
    setData(list => withRecord(list, saved));
    await refresh(); // The backend sorts them.
  }, message);

  return <>
    <Header title="Subscriptions" description="Manage the subscription plans the app sells." action={backend.ready && 'Add plan'} onAction={() => setAction({ kind: 'edit' })} />
    {!backend.ready ? <BackendAccess backend={backend} label="plans" /> : <>
      <StatBar items={[['Plans', plans.length, 'layers'], ['In the app', counts(plans, 'Active'), 'check'],
        ['Active subscribers', plans.reduce((sum, item) => sum + item.activeSubscribers, 0), 'people']]} />
      {!plans.length && <p className="panel empty">No plans yet. Add the first one.</p>}
      <div className="op-plans">{plans.map(item => <article className={`panel op-plan${item.recommended ? ' premium' : ''}`} key={item.id} aria-label={item.name}>
        <div className="section-header">
          <PlanName plan={item} />
          {item.recommended && <Badge tone="violet">Recommended</Badge>}
        </div>
        <div className="op-price">{priceOf(item)}</div>
        <p>{item.description}</p>
        <ul><li>{item.quality} streaming</li><li>{plural(item.screens, 'screen')} at a time</li>
          <li>{plural(item.devices, 'registered device')}</li>
          <li>Up to {plural(item.maxProfiles ?? 5, 'profile')}</li>
          {item.downloads && <li>Offline downloads</li>}{item.kids && <li>Kids profiles</li>}
          {item.features.map(feature => <li key={feature}>{feature}</li>)}</ul>
        <small>{item.activeSubscribers} active now · {item.totalSubscribers} in total</small>
        <div className="op-plan-footer">
          <StateSwitch on={item.state === 'Active'} label={`Sell ${item.name} in the app`} title={item.state === 'Active' ? 'Disable' : 'Enable'}
            onChange={on => save({ state: on ? 'Active' : 'Archived' }, item.id, on ? `${item.name} is on sale.` : `${item.name} is disabled. Its subscribers keep it until it ends.`)}>
            <StateBadge state={item.state} />
          </StateSwitch>
          <RowActions name={item.name} onView={open('view', item)} onEdit={open('edit', item)} onDelete={open('delete', item)} />
        </div>
      </article>)}</div>
    </>}
    {plan && action.kind === 'view' && <PlanDetails plan={plan} onEdit={open('edit', plan)} onClose={close} />}
    {action?.kind === 'edit' && <PlanEditor key={plan?.id ?? 'new'} plan={plan ? planValues(plan) : newPlan} others={plans.filter(item => item.id !== plan?.id)}
      editing={Boolean(plan)} onClose={close} onSave={async values => { if (await save(values, plan?.id, plan ? 'Plan saved.' : 'Plan created.')) close(); }} />}
    {plan && action.kind === 'delete' && <ConfirmDialog title="Delete this plan?" name={plan.name} detail={plural(plan.activeSubscribers, 'active subscriber')}
      confirmText="Delete plan" onClose={close} onConfirm={() => run(async () => {
        await api.remove(plan.id);
        setData(list => withoutRecord(list, plan.id));
      }, 'Plan deleted.')}>
      {plan.activeSubscribers ? 'Viewers are on this plan, so it cannot be deleted. Disable it instead: no one new can buy it and they keep it until it ends.'
        : 'The app stops selling it for good. Payment history keeps the plan’s name.'}
    </ConfirmDialog>}
  </>;
}
