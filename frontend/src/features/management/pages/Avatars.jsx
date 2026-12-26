import { useState } from 'react';
import { dateTimeLabel } from 'shared/lib/formatters';
import { fileSize } from 'shared/lib/files';
import { withoutRecord, withRecord } from 'shared/lib/records';
import DetailsDrawer, { Details, DetailsImage } from 'shared/ui/DetailsDrawer';
import RowActions, { StateSwitch } from 'shared/ui/RowActions';
import ArtworkField from '../components/ArtworkField';
import { Header, matches, RecordForm, RecordTable, SearchField, StatBar, StateBadge, useDraft } from '../components/AdminUi';
import { BackendAccess, useBackendRecords } from '../components/BackendAccess';
import ConfirmDialog from '../components/ConfirmDialog';
import { deleteAvatar, listAvatars, saveAvatar, setAvatarStatus } from '../avatarRepository';

const categories = ['General', 'Kids', 'Featured'];
const fields = [
  ['name', 'Avatar name', 'text', true],
  ['category', 'Collection', categories, true],
  ['status', 'Status', ['Published', 'Draft'], true, { help: 'Only Published avatars appear in the app.' }],
  ['sortOrder', 'Display order', 'number', false, { help: 'Lower numbers appear first.', min: 0, step: 1 }],
];
const blank = { name: '', category: 'General', status: 'Published', sortOrder: 0, imageUrl: '', artwork: null };
const byOrder = rows => [...rows].sort((a, b) => a.sortOrder - b.sortOrder);

function AvatarDetails({ avatar, onEdit, onClose }) {
  return <DetailsDrawer title={avatar.name} description="Profile avatar" onClose={onClose}
    actions={<button type="button" className="button primary" onClick={onEdit}>Edit avatar</button>}>
    <div className="drawer-summary">
      <DetailsImage url={avatar.imageUrl} alt={avatar.name} icon="profile" shape="round" />
      <div><strong>{avatar.name}</strong><div className="drawer-badges"><StateBadge state={avatar.status} /></div>
        <p>{avatar.status === 'Published' ? 'Viewers can choose it in Set up your profile and Edit Profile.' : 'Hidden from the app.'}</p></div>
    </div>
    <Details title="Avatar" fields={[
      ['Collection', avatar.category],
      ['Display order', avatar.sortOrder],
      ['Image', avatar.source === 'upload' ? 'Uploaded file' + (avatar.imageSize ? ', ' + fileSize(avatar.imageSize) : '') : 'Web link'],
      ['Added', dateTimeLabel(avatar.createdAt)],
      ['Last changed', dateTimeLabel(avatar.updatedAt)],
      ['Image address', <a className="inline-link" href={avatar.imageUrl} target="_blank" rel="noreferrer">{avatar.imageUrl}</a>],
    ]} />
  </DetailsDrawer>;
}

/** The app's avatar picker (GET /api/app/avatars) shows the Published ones. */
export default function Avatars({ run }) {
  const backend = useBackendRecords(listAvatars, []);
  const { data: rows, setData: setRows, ready } = backend;
  const [query, setQuery] = useState('');
  const [issue, setIssue] = useState('');
  const [action, setAction] = useState(null);
  const editor = useDraft();
  const selected = action && rows.find(row => row.id === action.id);
  const visible = byOrder(rows).filter(row => matches(query, [row.name, row.category]));

  function edit(record) {
    setIssue('');
    setAction(null);
    editor.open(record ? { ...record, artwork: null } : { ...blank, sortOrder: rows.length + 1 });
  }
  async function save(values) {
    if (!values.name.trim()) { setIssue('Enter an avatar name.'); return; }
    const previous = rows.find(row => row.id === values.id);
    if (await run(async () => {
      const saved = await saveAvatar(values, previous);
      setRows(current => withRecord(current, saved));
    }, previous ? 'Avatar saved.' : 'Avatar added.')) editor.close();
  }

  return <>
    <Header title="Avatars" description="Artwork viewers can choose as their profile picture in the app."
      action={ready && 'Add avatar'} onAction={() => edit()} />
    <BackendAccess backend={backend} label="avatars" />

    {ready && <>
      <StatBar items={[['Avatars', rows.length, 'profile'], ['Shown in the app', rows.filter(row => row.status === 'Published').length, 'check'],
        ['Hidden', rows.filter(row => row.status !== 'Published').length, 'close']]} />
      <RecordTable title="Avatars" rows={visible} empty={rows.length ? 'No avatars match your search.' : 'No avatars yet. Add one to show it in the app.'}
        filters={<SearchField label="Search avatars" value={query} onChange={setQuery} placeholder="Search avatars" />}
        columns={[
          ['Image', row => <DetailsImage url={row.imageUrl} icon="profile" shape="avatar" />],
          ['Name', row => <strong>{row.name}</strong>],
          ['Collection', row => row.category],
          ['Order', row => row.sortOrder],
          ['In the app', row => <StateSwitch on={row.status === 'Published'} label={`Show ${row.name} in the app`} title={row.status === 'Published' ? 'Hide' : 'Show'}
            onChange={on => run(async () => {
              const saved = await setAvatarStatus(row.id, on ? 'Published' : 'Draft');
              setRows(current => withRecord(current, saved));
            }, on ? `${row.name} is shown in the app.` : `${row.name} is hidden from the app.`)}><StateBadge state={row.status} /></StateSwitch>],
        ]}
        renderActions={row => <RowActions name={row.name} onView={() => setAction({ kind: 'view', id: row.id })} onEdit={() => edit(row)}
          onDelete={() => setAction({ kind: 'delete', id: row.id })} />} />
    </>}

    {editor.draft && <RecordForm title={editor.draft.id ? 'Edit avatar' : 'Add avatar'} values={editor.draft} fields={fields}
      onChange={(key, value) => { setIssue(''); editor.change(key, value); }} onSubmit={save} onClose={editor.close}
      submitText={editor.draft.id ? 'Save avatar' : 'Add avatar'} error={issue}>
      <ArtworkField imageUrl={editor.draft.imageUrl} artwork={editor.draft.artwork} onChange={editor.change} shape="square" />
    </RecordForm>}
    {selected && action.kind === 'view' && <AvatarDetails avatar={selected} onEdit={() => edit(selected)} onClose={() => setAction(null)} />}
    {selected && action.kind === 'delete' && <ConfirmDialog title="Delete avatar" name={selected.name} detail={selected.category} confirmText="Delete avatar"
      onClose={() => setAction(null)} onConfirm={() => run(async () => {
        await deleteAvatar(selected.id);
        setRows(current => withoutRecord(current, selected.id));
      }, 'Avatar deleted.')}>Viewers using it will be asked to choose a new avatar.</ConfirmDialog>}
  </>;
}
