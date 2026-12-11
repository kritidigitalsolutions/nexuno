import { useState } from 'react';
import Icon from 'shared/ui/Icon';
import { Header, PanelHead, RecordForm, RecordTable, useDraft, stateColumn } from '../components/AdminUi';

const draftKey = 'bhiyu-admin-feature-drafts-v1';
const platforms = ['Android', 'iOS'];
const statusField = ['state', 'Draft status', ['Draft', 'Ready for review'], true];
const configs = {
  'Google AdMob': {
    key: 'adPlacements', icon: 'megaphone', action: 'Add placement', list: 'Ad placements',
    description: 'Organize mobile ad placements by platform and format.',
    guidance: 'Save placement details here before connecting the app to AdMob. These drafts do not serve ads or change revenue settings.',
    empty: 'No ad placements drafted yet.',
    defaults: { name: '', platform: 'Android', format: 'Banner', unitId: '', state: 'Draft' },
    fields: [['name', 'Placement name', 'text', true], ['platform', 'Platform', platforms, true],
      ['format', 'Ad format', ['Banner', 'Interstitial', 'Rewarded', 'Native', 'App open'], true],
      ['unitId', 'Ad unit ID', 'text', false, { help: 'Optional while drafting.' }], statusField],
    columns: [['Platform', 'platform'], ['Format', 'format'], ['Ad unit ID', 'unitId']],
  },
};

export function readDrafts() {
  try { return JSON.parse(localStorage.getItem(draftKey)) || {}; } catch { return {}; }
}

export function saveDrafts(key, value) {
  localStorage.setItem(draftKey, JSON.stringify({ ...readDrafts(), [key]: value }));
}

/** Browser-only drafts for pages not connected to the backend yet (Google AdMob). */
export function FeatureDrafts({ page }) {
  const config = configs[page];
  const editor = useDraft();
  const [rows, setRows] = useState(() => {
    const saved = readDrafts()[config.key];
    return Array.isArray(saved) ? saved : [];
  });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const preview = editor.draft || rows[0];
  function open(record) {
    setError('');
    setNotice('');
    editor.open(record);
  }
  function close() { editor.close(); setError(''); }
  async function save(values) {
    const record = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value]));
    if (!record.name) {
      setError('Enter a title and complete the required fields.');
      return;
    }
    try {
      const entry = record.id ? record : { ...record, id: typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : String(Date.now()) };
      const next = record.id ? rows.map(row => row.id === record.id ? entry : row) : [entry, ...rows];
      saveDrafts(config.key, next);
      setRows(next);
      setError('');
      setNotice('Draft saved in this browser.');
      editor.close();
    } catch { setError('This browser could not save the draft.'); }
  }
  const form = editor.draft && <RecordForm title={editor.draft.id ? 'Edit draft' : config.action} values={editor.draft} fields={config.fields}
    onChange={editor.change} onSubmit={save} onClose={close} submitText="Save draft" error={error} />;
  return <>
    <Header title={page} description={config.description} action={config.action} onAction={() => open(config.defaults)} />
    <p className="op-info">{config.guidance}</p>
    {error && !editor.draft && <p className="editor-feedback" role="alert">{error}</p>}
    {notice && <p className="op-note" role="status">{notice}</p>}
    <div className="op-split">
      <div>
        {form}
        <RecordTable title={config.list} rows={rows} onEdit={open} empty={config.empty}
          columns={ [['Name', row => <strong>{row.name}</strong>], ...config.columns.map(([label, key]) => [label, row => row[key] || 'Not set']), stateColumn] } />
      </div>
      <section className="panel op-section op-app-preview">
        <PanelHead title="Draft preview" description="Review the details before connecting the app." />
        <article className="op-notice op-feature-preview">
          <span className="op-feature-icon"><Icon name={config.icon} size={19} /></span>
          <h3>{preview?.headline || preview?.name || 'Nothing to preview yet'}</h3>
          <p>{preview?.message || (preview ? 'Review the draft details and status in the list.' : 'Start a draft to preview it here.')}</p>
        </article>
      </section>
    </div>
  </>;
}
