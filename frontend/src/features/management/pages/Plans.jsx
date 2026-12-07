import { useState } from 'react';
import { useDraft, Header, RecordForm, StateBadge } from '../components/AdminUi';
import { money } from 'shared/lib/formatters';
import { planCycles, streamingQuality } from '../managementModel';

export default function Plans({ data, commit }) {
  const editor = useDraft();
  const [error, setError] = useState('');
  const fields = [
    ['name', 'Plan name', 'text', true], ['amount', 'Price in INR', 'number', true, { min: 0, max: 100000, step: '0.01' }],
    ['cycle', 'Billing interval', planCycles, true], ['quality', 'Max streaming quality', streamingQuality, true],
    ['screens', 'Simultaneous screens', 'number', true, { min: 1, max: 50 }], ['devices', 'Registered devices', 'number', true, { min: 1, max: 100 }],
    ['state', 'Plan availability', ['Active', 'Archived'], true], ['description', 'App description', 'textarea', true],
    ['downloads', 'Offline downloads', 'checkbox'], ['kids', 'Kids profiles', 'checkbox'],
  ];
  async function save(draft) {
    const name = draft.name.trim();
    if (!name || !draft.description.trim() || data.plans.some(plan => plan.id !== draft.id && plan.name.toLowerCase() === name.toLowerCase()) || Number(draft.screens) > Number(draft.devices)) {
      setError('Enter a unique name and description. Registered devices must cover simultaneous screens.');
      return;
    }
    if (await commit('plans', { ...draft, name, amount: Number(draft.amount), screens: Number(draft.screens), devices: Number(draft.devices) })) { editor.close(); setError(''); }
  }
  return <>
    <Header title="Subscriber Plans" description="Manage the subscription options shown in My Space." action="Add plan"
      onAction={() => { setError(''); editor.open({ name: '', amount: '', cycle: 'Monthly', quality: '720p', devices: 1, screens: 1, description: '', state: 'Active' }); }} />
    {error && <p className="editor-feedback" role="alert">{error}</p>}
    {editor.draft && <RecordForm title={editor.draft.id ? 'Edit plan' : 'New plan'} fields={fields} values={editor.draft} onChange={editor.change}
      onClose={() => { editor.close(); setError(''); }} onSubmit={save} />}
    <div className="op-plans">{data.plans.map(plan => {
      const subscribers = data.subscriptions.filter(sub => sub.plan === plan.id && sub.state === 'Active').length;
      return <article className={`panel op-plan${plan.id === 'premium' ? ' premium' : ''}`} key={plan.id}>
        <div className="section-header"><h2>{plan.name}</h2><StateBadge state={plan.state} /></div>
        <div className="op-price"><strong>{money.format(plan.amount)}</strong><span> / {plan.cycle === 'Yearly' ? 'year' : 'month'}</span></div>
        <p>{plan.description}</p>
        <ul><li>{plan.quality} streaming</li><li>{plan.screens} {plan.screens === 1 ? 'screen' : 'screens'} at a time</li>
          <li>{plan.devices} registered {plan.devices === 1 ? 'device' : 'devices'}</li>
          {plan.downloads && <li>Offline downloads</li>}{plan.kids && <li>Kids profiles</li>}</ul>
        <div className="op-plan-footer"><small>{subscribers} active · {money.format(subscribers * plan.amount)}</small>
          <button className="button secondary" type="button" aria-label={`Edit ${plan.name} plan`} onClick={() => { setError(''); editor.open(plan); }}>Edit plan</button></div>
      </article>;
    })}</div>
  </>;
}
