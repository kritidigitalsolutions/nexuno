import { useId, useState } from 'react';
import { fileSize } from 'shared/lib/files';
import { dateTimeLabel } from 'shared/lib/formatters';
import { Badge } from 'shared/ui/Badge';
import DetailsDrawer, { Details, DetailsImage, RecordList } from 'shared/ui/DetailsDrawer';
import Icon from 'shared/ui/Icon';
import RowActions, { StateSwitch } from 'shared/ui/RowActions';
import ArtworkField from '../components/ArtworkField';
import { Header, RecordForm, RecordTable, StatBar, StateBadge, useDraft } from '../components/AdminUi';
import { BackendAccess, useBackendRecords } from '../components/BackendAccess';
import ConfirmDialog from '../components/ConfirmDialog';
import { deleteBanner, listBannerTitles, listBanners, saveBanner, setBannerStatus } from '../bannerRepository';
import { profileTypes } from '../viewerRepository';

const linkChoices = [['none', 'Nothing'], ['content', 'Open a title'], ['url', 'Open a web link']];
const blank = { name: '', headline: '', status: 'Published', audience: [], linkType: 'none', contentId: '', linkUrl: '', imageUrl: '', artwork: null };

const loadBanners = async signal => {
  const [banners, titles] = await Promise.all([listBanners(signal), listBannerTitles(signal)]);
  return { banners, titles };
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

function BannerDetails({ banner, title, onEdit, onClose }) {
  return <DetailsDrawer title={banner.name} description="Home carousel banner" onClose={onClose}
    actions={<button type="button" className="button primary" onClick={onEdit}>Edit banner</button>}>
    <DetailsImage url={banner.imageUrl} alt={banner.name} />
    <div className="drawer-badges"><StateBadge state={banner.status} />{banner.audience.map(type => <Badge key={type}>{type}</Badge>)}</div>
    <Details title="Banner" fields={[
      ['Headline', banner.headline],
      ['Priority', banner.priority === 1 ? '1 · First' : banner.priority],
      ['Shown to', banner.audience.filter(type => !banner.hiddenFrom.includes(type)).join(', ') || 'Nobody'],
      ['Not shown because of the age rating', ratingNote(banner) || undefined],
      ['Image', banner.source === 'upload' ? 'Uploaded file' + (banner.imageSize ? ', ' + fileSize(banner.imageSize) : '') : 'Web link'],
      ['Added', dateTimeLabel(banner.createdAt)],
      ['Last changed', dateTimeLabel(banner.updatedAt)],
    ]} />
    {banner.linkType === 'content' && title ? <RecordList title="Opens this title" icon="film" records={[{
      id: title.id, name: title.name, image: (title.assets?.thumbnail || title.assets?.poster)?.url || '',
      lines: [[title.type, title.genre, title.rating].filter(Boolean).join(' · ')], badge: <StateBadge state={title.status} />,
    }]} count={0} />
      : <Details title="When tapped" fields={[['Opens', banner.linkType === 'url'
        ? <a className="inline-link" href={banner.linkUrl} target="_blank" rel="noreferrer">{banner.linkUrl}</a> : opens(banner)]]} />}
  </DetailsDrawer>;
}

/**
 * The app's home carousel (GET /api/app/banners) shows the Published banners for the active profile
 * (Kids, Teen or Adult) in priority order and opens the linked title or link.
 */
export default function Banners({ run }) {
  const backend = useBackendRecords(loadBanners, { banners: [], titles: [] });
  const { banners: rows, titles } = backend.data;
  const [issue, setIssue] = useState('');
  const [action, setAction] = useState(null);
  const editor = useDraft();
  const { ready, refresh } = backend;
  const selected = action && rows.find(row => row.id === action.id);

  function edit(record) {
    setIssue('');
    setAction(null);
    editor.open(record ? { ...record, contentId: record.contentId || '', linkUrl: record.linkUrl || '', artwork: null }
      : { ...blank, priority: rows.length + 1 });
  }
  // The priorities of the other banners move too, so every change reads the list again.
  async function save(values) {
    if (!values.name.trim()) { setIssue('Enter a banner name.'); return; }
    if (!values.audience.length) { setIssue('Choose who sees this banner: Kids, Teen or Adult.'); return; }
    const previous = rows.find(row => row.id === values.id);
    if (await run(async () => {
      const saved = await saveBanner(values, previous);
      await refresh();
      return saved;
    }, saved => [previous ? 'Banner saved.' : 'Banner added.', ratingNote(saved) && ratingNote(saved) + '.'].filter(Boolean).join(' '))) editor.close();
  }

  const draft = editor.draft;
  const fields = draft ? [
    ['name', 'Banner name', 'text', true],
    ['headline', 'Headline', 'text', false, { help: 'Optional text shown on the banner.', maxLength: 140 }],
    ['status', 'Status', ['Published', 'Draft'], true, { help: 'Only Published banners appear in the app.' }],
    ['priority', 'Priority', Array.from({ length: rows.length + (draft.id ? 0 : 1) }, (_, index) => [index + 1, index === 0 ? '1 · First' : String(index + 1)]),
      true, { help: 'Priority 1 appears first.' }],
    ['linkType', 'When tapped', linkChoices, true],
    ...(draft.linkType === 'content' ? [['contentId', 'Title to open', [['', titles.length ? 'Choose a title' : 'No titles in the Content Library yet'],
      ...titles.map(title => [title.id, `${title.name} · ${title.type}${title.status === 'Published' ? '' : ` (${title.status})`}`])], true,
      { help: 'Hidden in the app until this title is published.' }]] : []),
    ...(draft.linkType === 'url' ? [['linkUrl', 'Web link', 'url', true, { placeholder: 'https://example.com/offer' }]] : []),
  ] : [];

  return <>
    <Header title="Banners" description="Promotional banners of the app's home carousel. A tap opens the chosen title or link."
      action={ready && 'Add banner'} onAction={() => edit()} />
    <BackendAccess backend={backend} label="banners" />

    {ready && <>
      <StatBar items={[['Banners', rows.length, 'image'], ['Shown in the app', rows.filter(row => row.status === 'Published').length, 'check'],
        ['Hidden', rows.filter(row => row.status !== 'Published').length, 'close']]} />
      <RecordTable title="Banners" rows={rows} empty="No banners yet. Add one to show it in the app."
        columns={[
          ['Priority', row => row.priority],
          ['Image', row => <DetailsImage url={row.imageUrl} shape="banner" />],
          ['Name', row => <div className="op-banner-name"><strong>{row.name}</strong>{row.headline && <small>{row.headline}</small>}</div>],
          ['Shown to', row => <ShownTo banner={row} />],
          ['Opens', row => opens(row)],
          ['In the app', row => <StateSwitch on={row.status === 'Published'} label={`Show ${row.name} in the app`} title={row.status === 'Published' ? 'Hide' : 'Show'}
            onChange={on => run(async () => {
              await setBannerStatus(row.id, on ? 'Published' : 'Draft');
              await refresh();
            }, on ? `${row.name} is shown in the app.` : `${row.name} is hidden from the app.`)}><StateBadge state={row.status} /></StateSwitch>],
        ]}
        renderActions={row => <RowActions name={row.name} onView={() => setAction({ kind: 'view', id: row.id })} onEdit={() => edit(row)}
          onDelete={() => setAction({ kind: 'delete', id: row.id })} />} />
    </>}

    {draft && <RecordForm title={draft.id ? 'Edit banner' : 'Add banner'} values={draft} fields={fields}
      onChange={(key, value) => { setIssue(''); editor.change(key, value); }} onSubmit={save} onClose={editor.close}
      submitText={draft.id ? 'Save banner' : 'Add banner'} error={issue} scrollLabel="Banner details">
      <AudienceField value={draft.audience} onChange={value => { setIssue(''); editor.change('audience', value); }} />
      <ArtworkField imageUrl={draft.imageUrl} artwork={draft.artwork} onChange={editor.change} />
    </RecordForm>}
    {selected && action.kind === 'view' && <BannerDetails banner={selected} title={titles.find(title => title.id === selected.contentId)}
      onEdit={() => edit(selected)} onClose={() => setAction(null)} />}
    {selected && action.kind === 'delete' && <ConfirmDialog title="Delete banner" name={selected.name} detail={selected.headline} confirmText="Delete banner"
      onClose={() => setAction(null)} onConfirm={() => run(async () => {
        await deleteBanner(selected.id);
        await refresh();
      }, 'Banner deleted.')}>It disappears from the app&apos;s home carousel for good.</ConfirmDialog>}
  </>;
}
