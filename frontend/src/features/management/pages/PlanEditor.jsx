import { useState } from 'react';
import { Field, RecordForm } from '../components/AdminUi';
import { money } from 'shared/lib/formatters';
import { planCycles, streamingQuality } from '../managementModel';
import './PlanEditor.css';

const planIcons = [['', 'Default'], ['star', 'Star'], ['film', 'Film'], ['layers', 'Layers'], ['member', 'Badge']];

export const newPlan = {
  name: '', amount: '', cycle: 'Monthly', quality: '720p', screens: 1, devices: 1, maxProfiles: '', description: '', features: '',
  downloads: false, kids: false, recommended: false, icon: '', accentColor: '', sortOrder: 0, state: 'Active',
};
/** The editable fields of a stored plan, as the form shows them. */
export const planValues = plan => ({
  ...Object.fromEntries(Object.keys(newPlan).map(key => [key, plan[key] ?? ''])), features: plan.features.join('\n'),
});

/** Adds or edits a plan. `onSave` gets the values in the shape of POST /admin/plans. */
export default function PlanEditor({ plan, others, editing, onClose, onSave }) {
  const [draft, setDraft] = useState(plan);
  const [error, setError] = useState('');
  function onChange(key, value) {
    setError('');
    setDraft(old => ({ ...old, [key]: value }));
  }
  async function submit() {
    const name = draft.name.trim();
    const issue = others.some(item => item.name.trim().toLowerCase() === name.toLowerCase()) ? 'A plan with this name already exists. Choose a different name.'
      : !draft.description.trim() ? 'Enter a short app description.'
      : Number(draft.screens) > Number(draft.devices) ? 'Registered devices must be at least the number of simultaneous screens.' : '';
    setError(issue);
    if (issue) return;
    await onSave({
      ...draft, name, description: draft.description.trim(), amount: Number(draft.amount), screens: Number(draft.screens), devices: Number(draft.devices),
      maxProfiles: draft.maxProfiles === '' ? null : Number(draft.maxProfiles), sortOrder: Number(draft.sortOrder) || 0,
      features: draft.features.split('\n').map(line => line.trim()).filter(Boolean),
    });
  }
  const bind = key => ({ value: draft[key], onChange: value => onChange(key, value) });
  const amount = Number(draft.amount);
  const hasPrice = draft.amount != null && draft.amount !== '' && Number.isFinite(amount) && amount >= 0 && amount <= 100000;
  const accent = draft.accentColor;
  const choices = [
    ['1080p streaming', draft.quality === '1080p', () => onChange('quality', '1080p')],
    ['4K streaming', draft.quality === '4K', () => onChange('quality', '4K')],
    ['2 simultaneous screens', Number(draft.screens) === 2, () => { onChange('screens', 2); if (Number(draft.devices) < 2) onChange('devices', 2); }],
    ['4 registered devices', Number(draft.devices) === 4, () => { onChange('devices', 4); if (Number(draft.screens) > 4) onChange('screens', 4); }],
    ['Offline viewing', Boolean(draft.downloads), () => onChange('downloads', !draft.downloads)],
    ['Kids profiles', Boolean(draft.kids), () => onChange('kids', !draft.kids)],
  ];
  return <RecordForm dialogClassName="plan-editor-dialog" scrollLabel="Plan form fields" title={editing ? 'Edit subscription plan' : 'Create subscription plan'} fields={[]} values={draft}
    error={error} onClose={onClose} onSubmit={submit} submitText={editing ? 'Save changes' : 'Create plan'}>
    <div className="op-wide plan-editor">
      <div className="plan-editor-grid">
        <div className="op-wide"><Field {...bind('name')} label="Plan name" placeholder="e.g. Pro Premium" minLength={2} maxLength={60} required /></div>
        <Field {...bind('amount')} label="Price in INR" type="number" min={0} max={100000} step="0.01" inputMode="decimal" placeholder="e.g. 299" required />
        <Field {...bind('cycle')} label="Billing interval" type={planCycles} required />
        {hasPrice && <output className="op-wide plan-editor-rate" aria-label="Plan price preview">{money.format(amount)} / {draft.cycle === 'Yearly' ? 'year' : 'month'}</output>}
        <Field {...bind('maxProfiles')} label="Max profiles" type="number" min={1} max={5} placeholder="5" help="1 to 5. Empty means 5." />
        <Field {...bind('icon')} label="Card icon" type={planIcons} />
        <label className="upload-control plan-accent-control"><span>Accent color</span>
          <span className="plan-accent-picker"><input type="color" value={accent || '#3b82f6'} onChange={event => onChange('accentColor', event.target.value)} />
            <span aria-hidden="true">{accent ? accent.toUpperCase() : 'Default'}</span>
            {accent && <button type="button" className="text-button" onClick={() => onChange('accentColor', '')}>Reset</button>}</span>
        </label>
        <Field {...bind('sortOrder')} label="Order in the app" type="number" min={0} max={999} help="The lowest number is shown first." />
        <div className="op-wide plan-highlight"><Field {...bind('recommended')} label="Mark as recommended plan" type="checkbox" /></div>
      </div>
      <section className="plan-editor-section" aria-label="Quick suggestions">
        <h3>Quick suggestions</h3>
        <div className="plan-suggestions">{choices.map(([label, selected, apply]) =>
          <button key={label} className="choice-button" type="button" aria-pressed={selected} onClick={apply}>
            <span aria-hidden="true">{selected ? '\u2713' : '+'}</span>{label}
          </button>)}</div>
      </section>
      <section className="plan-editor-section" aria-label="Viewing limits">
        <h3>Viewing limits</h3>
        <div className="plan-editor-grid">
          <Field {...bind('quality')} label="Max streaming quality" type={streamingQuality} required />
          <Field {...bind('state')} label="Plan availability" type={['Active', 'Archived']} required />
          <Field {...bind('screens')} label="Simultaneous screens" type="number" min={1} max={50} required />
          <Field {...bind('devices')} label="Registered devices" type="number" min={1} max={100} required />
        </div>
      </section>
      <section className="plan-editor-section" aria-label="Included features">
        <h3>App listing</h3>
        <div className="plan-editor-grid">
          <Field {...bind('description')} label="App description" type="textarea" rows={3} maxLength={300} placeholder="Describe what viewers get with this plan" required />
          <Field {...bind('features')} label="Feature list" type="textarea" rows={4} placeholder={'One feature per line, e.g.\nAd-free streaming'} />
          <Field {...bind('downloads')} label="Offline downloads" type="checkbox" />
          <Field {...bind('kids')} label="Kids profiles" type="checkbox" />
        </div>
      </section>
    </div>
  </RecordForm>;
}
