import { useId, useState } from 'react';
import Icon from 'shared/ui/Icon';
import ArtworkField from '../components/ArtworkField';
import { Header, RecordForm, RecordTable, StateBadge, useDraft } from '../components/AdminUi';
import { BackendAccess, useBackendRecords } from '../components/BackendAccess';
import { deleteBanner, listBannerTitles, listBanners, saveBanner } from '../bannerRepository';
import { profileTypes } from '../viewerRepository';

const linkChoices = [['none', 'Nothing'], ['content', 'Open a title'], ['url', 'Open a web link']];
const blank = { name: '', headline: '', status: 'Published', audience: [], linkType: 'none', contentId: '', linkUrl: '', imageUrl: '', artwork: null };

const loadBanners = async signal => {
  const [banners, titles] = await Promise.all([listBanners(signal), listBannerTitles(signal)]);
  return { banners: Array.isArray(banners) ? banners : [], titles: Array.isArray(titles) ? titles : [] };
};

function linkHost(value) {
  try { return new URL(value).host; } catch { return value; }
}

function opens(row) {
  if (row.linkType === 'content') return row.contentTitle ? `Title: ${row.contentTitle}` : 'Title removed';
  if (row.linkType === 'url') return `Link: ${linkHost(row.linkUrl)}`;
  return 'Nothing';
}

/** Chosen profile types that cannot see the title the banner opens, in words ('' when there are none). */
const ratingNote = banner => (banner.hiddenFrom.length
  ? `Not shown to ${banner.hiddenFrom.join(' or ')}: the title is ${banner.contentRating ? 'rated ' + banner.contentRating : 'not rated'}` : '');

function ShownTo({ banner }) {
  const types = banner.audience.filter(type => !banner.hiddenFrom.includes(type));
  return <div className="op-banner-name"><span>{types.join(', ') || 'Nobody'}</span>
    {banner.hiddenFrom.length > 0 && <small>{ratingNote(banner)}</small>}</div>;
}

/** Which profile types get the banner: one or more. */
function AudienceField({ value, onChange }) {
  const id = useId();
  const toggle = type => onChange(profileTypes.filter(item => (item === type) !== value.includes(item)));
  return <div className="op-banner-audience op-wide" role="group" aria-labelledby={id + '-label'} aria-describedby={id + '-help'}>
    <strong id={id + '-label'}>Show to</strong>
    <div>{profileTypes.map(type => <button key={type} type="button" className="choice-button" aria-pressed={value.includes(type)}
      onClick={() => toggle(type)}>{value.includes(type) && <Icon name="check" size={14} />}{type}</button>)}</div>
    <small id={id + '-help'}>Choose one or more. A profile that is too young for the linked title does not get the banner.</small>
  </div>;
}

function BannerImage({ banner }) {
  const [failed, setFailed] = useState(false);
  if (!banner.imageUrl || failed) return <span className="op-feature-icon"><Icon name="image" size={19} /></span>;
  return <img className="op-banner-thumb" src={banner.imageUrl} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

/**
 * Studio Panel → Banners. Banners are saved on the backend; the app's home carousel
 * (GET /api/app/banners) shows the Published ones for the active profile (Kids, Teen or Adult) in
 * priority order and opens the linked title or link.
 */
export default function Banners() {
  const backend = useBackendRecords(loadBanners, { banners: [], titles: [] });
  const { banners: rows, titles } = backend.data;
  const setRows = update => backend.setData(current => ({ ...current, banners: update(current.banners) }));
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [removing, setRemoving] = useState(null);
  const editor = useDraft();
  const { ready } = backend;

  function open(record) {
    setError('');
    setNotice('');
    editor.open(record.id
      ? { ...record, contentId: record.contentId || '', linkUrl: record.linkUrl || '', artwork: null }
      : { ...blank, priority: rows.length + 1 });
  }

  async function save(values) {
    if (!values.name?.trim()) { setError('Enter a banner name.'); return; }
    if (!values.audience.length) { setError('Choose who sees this banner: Kids, Teen or Adult.'); return; }
    try {
      const previous = values.id ? rows.find(row => row.id === values.id) : null;
      const saved = await saveBanner(values, previous);
      // Priorities of the other banners move too: read the order back.
      const fresh = await listBanners();
      setRows(() => Array.isArray(fresh) ? fresh : []);
      const note = ratingNote(saved);
      setNotice((previous ? 'Banner saved.' : 'Banner added.') + (note && ` ${note}.`));
      setError('');
      editor.close();
    } catch (issue) {
      if (issue.status === 401) { editor.close(); backend.requireSignIn(); return; }
      setError(issue.message || 'The banner could not be saved.');
    }
  }

  async function remove() {
    try {
      await deleteBanner(removing.id);
      const fresh = await listBanners();
      setRows(() => Array.isArray(fresh) ? fresh : []);
      setNotice('Banner deleted.');
      setError('');
      setRemoving(null);
    } catch (issue) {
      if (issue.status === 401) { setRemoving(null); backend.requireSignIn(); return; }
      setError(issue.message || 'The banner could not be deleted.');
    }
  }

  const draft = editor.draft;
  const fields = draft ? [
    ['name', 'Banner name', 'text', true],
    ['headline', 'Headline', 'text', false, { help: 'Optional text shown on the banner.', maxLength: 140 }],
    ['status', 'Status', ['Published', 'Draft'], true, { help: 'Only Published banners appear in the app.' }],
    ['priority', 'Priority', Array.from({ length: rows.length + (draft.id ? 0 : 1) }, (_, index) => [index + 1, index === 0 ? '1 · First' : String(index + 1)]),
      true, { help: 'Priority 1 appears first.' }],
    ['linkType', 'When tapped', linkChoices, true],
    ...(draft.linkType === 'content' ? [['contentId', 'Title to open', [['', titles.length ? 'Choose a title' : 'No titles on the backend yet'],
      ...titles.map(title => [title.id, `${title.name} · ${title.type}${title.status === 'Published' ? '' : ` (${title.status})`}`])], true,
      { help: 'Hidden in the app until this title is published.' }]] : []),
    ...(draft.linkType === 'url' ? [['linkUrl', 'Web link', 'url', true, { placeholder: 'https://example.com/offer' }]] : []),
  ] : [];

  return <>
    <Header title="Banners" description="Prepare promotional banners for the app."
      action={ready ? 'Add banner' : undefined} onAction={() => open(blank)} />
    <p className="op-info">Banners are saved on the Nexuno backend. Published banners appear in the app's home carousel, for the profiles you choose, in priority order. A tap opens the chosen title or link.</p>
    {notice && <p className="op-note" role="status">{notice}</p>}
    {error && !draft && !removing && ready && <p className="editor-feedback" role="alert">{error}</p>}
    <BackendAccess backend={backend} label="banners" />

    {ready && <RecordTable title="Banners" rows={rows} empty="No banners yet. Add one to show it in the app."
      columns={[
        ['Priority', row => row.priority],
        ['Image', row => <BannerImage banner={row} />],
        ['Name', row => <div className="op-banner-name"><strong>{row.name}</strong>{row.headline && <small>{row.headline}</small>}</div>],
        ['Shown to', row => <ShownTo banner={row} />],
        ['Opens', row => opens(row)],
        ['Status', row => <StateBadge state={row.status} />],
      ]}
      renderActions={row => <div className="row-actions">
        <button type="button" className="icon-button" aria-label={'Edit ' + row.name} title="Edit" onClick={() => open(row)}><Icon name="edit" size={16} /></button>
        <button type="button" className="icon-button" aria-label={'Delete ' + row.name} title="Delete" onClick={() => { setError(''); setRemoving(row); }}><Icon name="trash" size={16} /></button>
      </div>} />}

    {draft && <RecordForm title={draft.id ? 'Edit banner' : 'Add banner'} values={draft} fields={fields}
      onChange={editor.change} onSubmit={save} onClose={() => { editor.close(); setError(''); }}
      submitText={draft.id ? 'Save banner' : 'Add banner'} error={error} scrollLabel="Banner details">
      <AudienceField value={draft.audience} onChange={value => editor.change('audience', value)} />
      <ArtworkField imageUrl={draft.imageUrl} artwork={draft.artwork} onChange={editor.change} />
    </RecordForm>}
    {removing && <RecordForm title="Delete banner" fields={[]} values={{}} error={error}
      description={`Delete ${removing.name}? It disappears from the app's home carousel.`}
      submitText="Delete banner" submitTone="action-danger" onSubmit={remove} onClose={() => { setRemoving(null); setError(''); }} />}
  </>;
}
