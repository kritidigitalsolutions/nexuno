import { useState } from 'react';
import { useDraft, Header, StateBadge } from '../components/AdminUi';
import { money } from 'shared/lib/formatters';
import PlanEditor, { isPlanAccent, planIcons } from './PlanEditor';
import Icon from 'shared/ui/Icon';
import { Badge } from 'shared/ui/Badge';

export default function Plans({ data, commit }) {
  const editor = useDraft();
  const [error, setError] = useState('');
  async function save(draft) {
    const name = draft.name.trim();
    const description = draft.description.trim();
    if (!name) { setError('Enter a plan name.'); return; }
    if (data.plans.some(plan => plan.id !== draft.id && plan.name.trim().toLowerCase() === name.toLowerCase())) {
      setError('A plan with this name already exists. Choose a different name.'); return;
    }
    if (!description) { setError('Enter a short app description.'); return; }
    if (Number(draft.screens) > Number(draft.devices)) {
      setError('Registered devices must be at least the number of simultaneous screens.'); return;
    }
    if (await commit('plans', { ...draft, name, description, amount: Number(draft.amount), maxProfiles: draft.maxProfiles ? Number(draft.maxProfiles) : undefined, screens: Number(draft.screens), devices: Number(draft.devices) })) { editor.close(); setError(''); }
  }
  return <>
    <Header title="Subscriptions" description="Manage the subscription options shown in My Space." action="Add plan"
      onAction={() => { setError(''); editor.open({ name: '', amount: '', cycle: 'Monthly', quality: '720p', devices: 1, screens: 1, description: '', state: 'Active' }); }} />
    {error && !editor.draft && <p className="editor-feedback" role="alert">{error}</p>}
    {editor.draft && <PlanEditor draft={editor.draft} onChange={(key, value) => { setError(''); editor.change(key, value); }}
      onClose={() => { editor.close(); setError(''); }} error={error} onSubmit={save} />}
    <div className="op-plans">{data.plans.map(plan => {
      const subscribers = data.subscriptions.filter(sub => sub.plan === plan.id && sub.state === 'Active').length;
      return <article className={`panel op-plan${plan.id === 'premium' ? ' premium' : ''}`} key={plan.id}>
        <div className="section-header">
          <div className="plan-card-name">{planIcons.some(([id]) => id && id === plan.cardIcon) && <Icon name={plan.cardIcon} size={16} />}<h2>{plan.name}</h2>
            {isPlanAccent(plan.cardAccent) && <span aria-hidden="true" className="plan-card-accent" style={{ backgroundColor: plan.cardAccent }} />}</div>
          <div className="plan-card-badges">{plan.popular && <Badge tone="violet">Popular</Badge>}<StateBadge state={plan.state} /></div>
        </div>
        <div className="op-price"><strong>{money.format(plan.amount)}</strong><span> / {plan.cycle === 'Yearly' ? 'year' : 'month'}</span></div>
        <p>{plan.description}</p>
        <ul><li>{plan.quality} streaming</li><li>{plan.screens} {plan.screens === 1 ? 'screen' : 'screens'} at a time</li>
          <li>{plan.devices} registered {plan.devices === 1 ? 'device' : 'devices'}</li>
          {plan.maxProfiles > 0 && <li>{plan.maxProfiles} maximum profiles</li>}
          {plan.downloads && <li>Offline downloads</li>}{plan.kids && <li>Kids profiles</li>}</ul>
        <div className="op-plan-footer"><small>{subscribers} active · {money.format(subscribers * plan.amount)}</small>
          <button className="button secondary" type="button" aria-label={`Edit ${plan.name} plan`} onClick={() => { setError(''); editor.open(plan); }}>Edit plan</button></div>
      </article>;
    })}</div>
  </>;
}
