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
  'Push Notifications': {
    key: 'pushDrafts', icon: 'bell', action: 'New push draft', list: 'Push drafts',
    description: 'Draft device notifications separately from in-app announcements.',
    guidance: 'Device delivery is not connected. Saving a draft will not notify anyone.',
    empty: 'No push notifications drafted yet.',
    defaults: { name: '', message: '', audience: 'All users', platform: 'All platforms', state: 'Draft' },
    fields: [['name', 'Notification title', 'text', true, { maxLength: 80 }],
      ['audience', 'Recipient group', ['All users', 'Subscribers', 'Non-subscribers'], true],
      ['platform', 'Platform', ['All platforms', ...platforms], true], statusField,
      ['message', 'Message', 'textarea', true, { maxLength: 320, rows: 4 }]],
    columns: [['Recipient group', 'audience'], ['Platform', 'platform']],
  },
  Banners: {
    key: 'banners', icon: 'image', action: 'Add banner', list: 'Banner drafts',
    description: 'Prepare promotional banners for the app.',
    guidance: 'Banner drafts are saved in this browser. They are not published to the customer app.',
    empty: 'No banners drafted yet.',
    defaults: { name: '', imageUrl: '', placement: 'Home hero', headline: '', state: 'Draft' },
    fields: [['name', 'Banner name', 'text', true], ['placement', 'Placement', ['Home hero', 'Home carousel', 'Offers'], true],
      ['imageUrl', 'Artwork URL', 'url', true, { placeholder: 'https://…' }],
      ['headline', 'Headline', 'text'], statusField],
    columns: [['Placement', 'placement'], ['Headline', 'headline']],
  },
  Avatars: {
    key: 'avatars', icon: 'profile', action: 'Add avatar', list: 'Avatar drafts',
    description: 'Curate artwork for the viewer profile avatar picker.',
    guidance: 'Avatar drafts are saved in this browser. The app avatar picker is not connected to this collection.',
    empty: 'No avatars drafted yet.',
    defaults: { name: '', imageUrl: '', category: 'General', state: 'Draft' },
    fields: [['name', 'Avatar name', 'text', true], ['category', 'Collection', ['General', 'Kids', 'Featured'], true],
      ['imageUrl', 'Artwork URL', 'url', true, { placeholder: 'https://…' }], statusField],
    columns: [['Collection', 'category']],
  },
};

function readDrafts() {
  try { return JSON.parse(localStorage.getItem(draftKey)) || {}; } catch { return {}; }
}

function saveDrafts(key, value) {
  localStorage.setItem(draftKey, JSON.stringify({ ...readDrafts(), [key]: value }));
}

function imageAddress(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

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
  const artwork = imageAddress(preview?.imageUrl);
  function open(record) {
    setError('');
    setNotice('');
    editor.open(record);
  }
  function save(values) {
    const record = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value]));
    if (!record.name || (config.key === 'pushDrafts' && !record.message)) {
      setError('Enter a title and complete the required fields.');
      return;
    }
    if (Object.hasOwn(record, 'imageUrl') && !imageAddress(record.imageUrl)) {
      setError('Enter a valid HTTPS artwork URL.');
      return;
    }
    try {
      const next = record.id
        ? rows.map(row => row.id === record.id ? record : row)
        : [{ ...record, id: typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : String(Date.now()) }, ...rows];
      saveDrafts(config.key, next);
      setRows(next);
      setError('');
      setNotice('Draft saved in this browser.');
      editor.close();
    } catch { setError('This browser could not save the draft.'); }
  }
  return <>
    <Header title={page} description={config.description} action={config.action} onAction={() => open(config.defaults)} />
    <p className="op-info">{config.guidance}</p>
    {error && <p className="editor-feedback" role="alert">{error}</p>}
    {notice && <p className="op-note" role="status">{notice}</p>}
    <div className="op-split">
      <div>
        {editor.draft && <RecordForm title={editor.draft.id ? 'Edit draft' : config.action} values={editor.draft}
          fields={config.fields} onChange={editor.change} onSubmit={save} onClose={() => { editor.close(); setError(''); }} submitText="Save draft" />}
        <RecordTable title={config.list} rows={rows} onEdit={open} empty={config.empty}
          columns={ [['Name', row => <strong>{row.name}</strong>], ...config.columns.map(([label, key]) => [label, row => row[key] || 'Not set']), stateColumn] } />
      </div>
      <section className="panel op-section op-app-preview">
        <PanelHead title="Draft preview" description="Review the details before connecting the app." />
        <article className="op-notice op-feature-preview">
          {artwork ? <img className={config.key === 'avatars' ? 'op-feature-avatar' : 'op-feature-banner'} src={artwork}
            key={artwork} alt="Draft artwork preview" loading="lazy" referrerPolicy="no-referrer"
            onError={event => { event.currentTarget.hidden = true; }} /> : <span className="op-feature-icon"><Icon name={config.icon} size={19} /></span>}
          <h3>{preview?.headline || preview?.name || 'Nothing to preview yet'}</h3>
          <p>{preview?.message || (preview ? 'Review the draft details and status in the list.' : 'Start a draft to preview it here.')}</p>
        </article>
      </section>
    </div>
  </>;
}

export function Watchlist() {
  const [settings, setSettings] = useState(() => ({ name: 'My Watchlist', limit: 100, enabled: true, ...readDrafts().watchlist }));
  const [status, setStatus] = useState(null);
  const fields = [
    ['name', 'Watchlist label', 'text', true, { maxLength: 50 }],
    ['limit', 'Maximum saved titles', 'number', true, { min: 1, max: 1000, step: 1 }],
    ['enabled', 'Proposed enabled state', 'checkbox'],
  ];
  function save(values) {
    const name = values.name.trim();
    const limit = Number(values.limit);
    if (!name || !Number.isInteger(limit) || limit < 1 || limit > 1000) {
      setStatus({ error: true, text: 'Enter a label and a limit between 1 and 1,000.' });
      return;
    }
    try {
      saveDrafts('watchlist', { ...values, name, limit });
      setStatus({ text: 'Watchlist draft saved in this browser.' });
    } catch { setStatus({ error: true, text: 'This browser could not save the draft.' }); }
  }
  return <>
    <Header title="Watchlist" description="Draft the settings for titles viewers save to watch later." />
    <p className="op-info">The viewer watchlist is not connected here. These draft settings do not change customer watchlists.</p>
    {status && <p className={status.error ? 'editor-feedback' : 'op-note'} role={status.error ? 'alert' : 'status'}>{status.text}</p>}
    <RecordForm title="Watchlist settings" fields={fields} values={settings} submitText="Save draft"
      onChange={(key, value) => setSettings(current => ({ ...current, [key]: value }))} onSubmit={save} />
  </>;
}

export function Downloads({ data, commit }) {
  const editor = useDraft();
  const plans = data.plans || [];
  async function save(plan) {
    if (await commit('plans', plan, 'Download access updated.')) editor.close();
  }
  return <>
    <Header title="Downloads" description="Manage offline download access by subscriber plan." />
    {editor.draft && <RecordForm title={'Offline access for ' + editor.draft.name} values={editor.draft}
      fields={ [['downloads', 'Allow offline downloads', 'checkbox']] } onChange={editor.change}
      onSubmit={save} onClose={editor.close} />}
    <RecordTable title="Download access by plan" rows={plans} empty="No subscriber plans yet."
      onEdit={editor.open} editLabel="Edit download access for"
      columns={ [['Plan', row => <strong>{row.name}</strong>], ['Offline downloads', row => row.downloads ? 'Allowed' : 'Not allowed'], stateColumn] } />
    <p className="op-note">This page updates plan entitlements, not individual devices or download history.</p>
  </>;
}
