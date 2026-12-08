import { Field, RecordForm } from '../components/AdminUi';
import { money } from 'shared/lib/formatters';
import { planCycles, streamingQuality } from '../managementModel';
import './PlanEditor.css';

export const planIcons = [['', 'Default'], ['star', 'Star'], ['film', 'Film'], ['layers', 'Layers'], ['member', 'Badge']];
export const isPlanAccent = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

export default function PlanEditor({ draft, error, onChange, onClose, onSubmit }) {
  const bind = key => ({ value: draft[key], onChange: value => onChange(key, value) });
  const amount = Number(draft.amount);
  const hasPrice = draft.amount != null && draft.amount !== '' && Number.isFinite(amount) && amount >= 0 && amount <= 100000;
  const accent = isPlanAccent(draft.cardAccent) ? draft.cardAccent : '';
  const choices = [
    ['1080p streaming', draft.quality === '1080p', () => onChange('quality', '1080p')],
    ['4K streaming', draft.quality === '4K', () => onChange('quality', '4K')],
    ['2 simultaneous screens', Number(draft.screens) === 2, () => { onChange('screens', 2); if (Number(draft.devices) < 2) onChange('devices', 2); }],
    ['4 registered devices', Number(draft.devices) === 4, () => { onChange('devices', 4); if (Number(draft.screens) > 4) onChange('screens', 4); }],
    ['Offline viewing', Boolean(draft.downloads), () => onChange('downloads', !draft.downloads)],
    ['Kids profiles', Boolean(draft.kids), () => onChange('kids', !draft.kids)],
  ];
  return <RecordForm dialogClassName="plan-editor-dialog" scrollLabel="Plan form fields" title={draft.id ? 'Edit subscription plan' : 'Create subscription plan'} fields={[]} values={draft}
    error={error} onClose={onClose} onSubmit={onSubmit} submitText={draft.id ? 'Save changes' : 'Create plan'}>
    <div className="op-wide plan-editor">
      <div className="plan-editor-grid">
        <div className="op-wide"><Field {...bind('name')} label="Plan name" placeholder="e.g. Pro Premium" required /></div>
        <Field {...bind('amount')} label="Price in INR" type="number" min={0} max={100000} step="0.01" inputMode="decimal" placeholder="e.g. 299" required />
        <Field {...bind('cycle')} label="Billing interval" type={planCycles} required />
        {hasPrice && <output className="op-wide plan-editor-rate" aria-label="Plan price preview">{money.format(amount)} / {draft.cycle === 'Yearly' ? 'year' : 'month'}</output>}
        <Field {...bind('maxProfiles')} label="Max profiles" type="number" min={1} max={100} placeholder="e.g. 3" />
        <Field {...bind('cardIcon')} label="Card icon" type={planIcons} />
        <label className="upload-control plan-accent-control"><span>Accent color</span>
          <span className="plan-accent-picker"><input type="color" value={accent || '#3b82f6'} onChange={event => onChange('cardAccent', event.target.value)} />
            <span aria-hidden="true">{accent ? accent.toUpperCase() : 'Default'}</span></span>
        </label>
        <div className="plan-highlight"><span>Highlight settings</span><Field {...bind('popular')} label="Mark as popular plan" type="checkbox" /></div>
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
          <Field {...bind('description')} label="App description" type="textarea" rows={3} placeholder="Describe what viewers get with this plan" required />
          <Field {...bind('downloads')} label="Offline downloads" type="checkbox" />
          <Field {...bind('kids')} label="Kids profiles" type="checkbox" />
        </div>
      </section>
    </div>
  </RecordForm>;
}
