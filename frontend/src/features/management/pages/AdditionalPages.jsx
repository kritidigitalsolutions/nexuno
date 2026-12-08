import { useState } from 'react';
import { commitArtwork } from 'features/catalog/media/localMediaStore';
import { AssetImage } from 'features/catalog/components/AssetPreview';
import { orderBanners, placeBanner } from '../bannerPriority';
import Icon from 'shared/ui/Icon';
import ArtworkField from '../components/ArtworkField';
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
  Banners: {
    key: 'banners', icon: 'image', action: 'Add banner', list: 'Banner drafts',
    description: 'Prepare promotional banners for the app.',
    guidance: 'Banner drafts are saved in this browser. They are not published to the customer app.',
    empty: 'No banners drafted yet.',
    defaults: { name: '', imageUrl: '', headline: '', state: 'Draft' },
    fields: [['name', 'Banner name', 'text', true], ['headline', 'Headline', 'text'], statusField],
    columns: [['Headline', 'headline']],
  },
  Avatars: {
    key: 'avatars', icon: 'profile', action: 'Add avatar', list: 'Avatar drafts',
    description: 'Curate artwork for the viewer profile avatar picker.',
    guidance: 'Avatar drafts are saved in this browser. The app avatar picker is not connected to this collection.',
    empty: 'No avatars drafted yet.',
    defaults: { name: '', imageUrl: '', category: 'General', state: 'Draft' },
    fields: [['name', 'Avatar name', 'text', true], ['category', 'Collection', ['General', 'Kids', 'Featured'], true],
statusField],
    columns: [['Collection', 'category']],
  },
};

export function readDrafts() {
  try { return JSON.parse(localStorage.getItem(draftKey)) || {}; } catch { return {}; }
}

export function saveDrafts(key, value) {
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
  const banners = page === 'Banners';
  const acceptsArtwork = banners || page === 'Avatars';
  const editor = useDraft();
  const [rows, setRows] = useState(() => {
    const saved = readDrafts()[config.key];
    return Array.isArray(saved) ? (banners ? orderBanners(saved) : saved) : [];
  });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const preview = banners ? null : editor.draft || rows[0];
  const artwork = imageAddress(preview?.imageUrl);
  function open(record) {
    setError('');
    setNotice('');
    editor.open(banners && !record.id ? { ...record, priority: rows.length + 1 } : record);
  }
  function close() { editor.close(); setError(''); }
  async function save(values) {
    const record = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value]));
    if (!record.name) {
      setError('Enter a title and complete the required fields.');
      return;
    }
    if (acceptsArtwork && record.artwork?.kind !== 'local' && !imageAddress(record.imageUrl)) {
      setError('Upload artwork or enter a valid HTTPS artwork URL.');
      return;
    }
    try {
      const entry = record.id ? record : { ...record, id: typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : String(Date.now()) };
      const persist = artwork => {
        const savedEntry = { ...entry, ...(acceptsArtwork && { artwork }) };
        const next = banners ? placeBanner(rows, savedEntry)
          : record.id ? rows.map(row => row.id === record.id ? savedEntry : row) : [savedEntry, ...rows];
        saveDrafts(config.key, next);
        setRows(next);
      };
      if (entry.artwork?.file) await commitArtwork(entry.artwork, persist);
      else persist(entry.artwork);
      setError('');
      setNotice('Draft saved in this browser.');
      editor.close();
    } catch { setError('This browser could not save the draft.'); }
  }
  const formTitle = editor.draft?.id ? (banners ? 'Edit banner' : 'Edit draft') : config.action;
  const formFields = banners && editor.draft ? [...config.fields, ['priority', 'Priority',
    Array.from({ length: rows.length + (editor.draft.id ? 0 : 1) }, (_, index) => [index + 1, index === 0 ? '1 · First' : String(index + 1)]),
    true, { help: 'Priority 1 appears first.' }]] : config.fields;
  const form = editor.draft && <RecordForm title={formTitle} values={editor.draft} fields={formFields}
    onChange={editor.change} onSubmit={save} onClose={close} submitText="Save draft" error={error}>
    {acceptsArtwork && <ArtworkField imageUrl={editor.draft.imageUrl} artwork={editor.draft.artwork} onChange={editor.change} />}
  </RecordForm>;
  return <>
    <Header title={page} description={config.description} action={config.action} onAction={() => open(config.defaults)} />
    <p className="op-info">{config.guidance}</p>
    {error && !editor.draft && <p className="editor-feedback" role="alert">{error}</p>}
    {notice && <p className="op-note" role="status">{notice}</p>}
    <div className={banners ? undefined : 'op-split'}>
      <div>
        {form}
        <RecordTable title={config.list} rows={rows} onEdit={open} empty={config.empty}
          columns={ [...(banners ? [['Priority', row => row.priority]] : []), ['Name', row => <strong>{row.name}</strong>], ...config.columns.map(([label, key]) => [label, row => row[key] || 'Not set']), stateColumn] } />
      </div>
      {!banners && <section className="panel op-section op-app-preview">
        <PanelHead title="Draft preview" description="Review the details before connecting the app." />
        <article className="op-notice op-feature-preview">
          {preview?.artwork?.kind === 'local' ? <AssetImage asset={preview.artwork} alt="Draft artwork preview" className="op-feature-avatar" /> : artwork ? <img className={config.key === 'avatars' ? 'op-feature-avatar' : 'op-feature-banner'} src={artwork}
            key={artwork} alt="Draft artwork preview" loading="lazy" referrerPolicy="no-referrer"
            onError={event => { event.currentTarget.hidden = true; }} /> : <span className="op-feature-icon"><Icon name={config.icon} size={19} /></span>}
          <h3>{preview?.headline || preview?.name || 'Nothing to preview yet'}</h3>
          <p>{preview?.message || (preview ? 'Review the draft details and status in the list.' : 'Start a draft to preview it here.')}</p>
        </article>
      </section>}
    </div>
  </>;
}
