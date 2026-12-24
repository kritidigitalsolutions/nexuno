import { useState } from 'react';
import Icon from 'shared/ui/Icon';
import ArtworkField from '../components/ArtworkField';
import { Header, PanelHead, RecordForm, RecordTable, StateBadge, useDraft } from '../components/AdminUi';
import { BackendAccess, useBackendRecords } from '../components/BackendAccess';
import { deleteAvatar, listAvatars, saveAvatar } from '../avatarRepository';

const categories = ['General', 'Kids', 'Featured'];
const fields = [
  ['name', 'Avatar name', 'text', true],
  ['category', 'Collection', categories, true],
  ['status', 'Status', ['Published', 'Draft'], true, { help: 'Only Published avatars appear in the app.' }],
  ['sortOrder', 'Display order', 'number', false, { help: 'Lower numbers appear first.', min: 0, step: 1 }],
];
const blank = { name: '', category: 'General', status: 'Published', sortOrder: 0, imageUrl: '', artwork: null };
const loadAvatars = async signal => {
  const avatars = await listAvatars(signal);
  return Array.isArray(avatars) ? avatars : [];
};

function AvatarImage({ avatar, className }) {
  const [failed, setFailed] = useState(false);
  if (!avatar?.imageUrl || failed) return <span className="op-feature-icon"><Icon name="profile" size={19} /></span>;
  return <img className={className} src={avatar.imageUrl} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

/**
 * Studio Panel → Avatars. Avatars are saved on the backend; the app's avatar picker
 * (GET /api/app/avatars) shows the Published ones.
 */
export default function Avatars() {
  const backend = useBackendRecords(loadAvatars, []);
  const { data: rows, setData: setRows } = backend;
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [removing, setRemoving] = useState(null);
  const editor = useDraft();

  const preview = editor.draft?.artwork?.kind === 'local' ? null : editor.draft || rows.find(row => row.id === selectedId) || rows[0];

  function open(record) {
    setError('');
    setNotice('');
    editor.open(record.id ? { ...record, artwork: null } : { ...blank, sortOrder: rows.length + 1 });
  }

  async function save(values) {
    if (!values.name?.trim()) { setError('Enter an avatar name.'); return; }
    try {
      const previous = values.id ? rows.find(row => row.id === values.id) : null;
      const saved = await saveAvatar(values, previous);
      setRows(current => (previous ? current.map(row => row.id === saved.id ? saved : row) : [...current, saved])
        .sort((a, b) => a.sortOrder - b.sortOrder));
      setSelectedId(saved.id);
      setNotice(previous ? 'Avatar saved.' : 'Avatar added.');
      setError('');
      editor.close();
    } catch (issue) {
      if (issue.status === 401) { editor.close(); backend.requireSignIn(); return; }
      setError(issue.message || 'The avatar could not be saved.');
    }
  }

  async function remove() {
    try {
      await deleteAvatar(removing.id);
      setRows(current => current.filter(row => row.id !== removing.id));
      setNotice('Avatar deleted.');
      setError('');
      setRemoving(null);
    } catch (issue) {
      if (issue.status === 401) { setRemoving(null); backend.requireSignIn(); return; }
      setError(issue.message || 'The avatar could not be deleted.');
    }
  }

  const { ready } = backend;
  return <>
    <Header title="Avatars" description="Curate artwork for the viewer profile avatar picker."
      action={ready ? 'Add avatar' : undefined} onAction={() => open(blank)} />
    <p className="op-info">Avatars are saved on the Nexuno backend. Published avatars appear in the app's avatar picker on Set up your profile and Edit Profile.</p>
    {notice && <p className="op-note" role="status">{notice}</p>}
    {error && !editor.draft && !removing && ready && <p className="editor-feedback" role="alert">{error}</p>}
    <BackendAccess backend={backend} label="avatars" />

    {ready && <div className="op-split">
      <div>
        <RecordTable title="Avatars" rows={rows} empty="No avatars yet. Add one to show it in the app."
          columns={[
            ['Image', row => <AvatarImage avatar={row} className="op-avatar-thumb" />],
            ['Name', row => <strong>{row.name}</strong>],
            ['Collection', row => row.category],
            ['Order', row => row.sortOrder],
            ['Status', row => <StateBadge state={row.status} />],
          ]}
          renderActions={row => <div className="row-actions">
            <button type="button" className="icon-button" aria-label={'Preview ' + row.name} title="Preview" onClick={() => setSelectedId(row.id)}><Icon name="eye" size={16} /></button>
            <button type="button" className="icon-button" aria-label={'Edit ' + row.name} title="Edit" onClick={() => open(row)}><Icon name="edit" size={16} /></button>
            <button type="button" className="icon-button" aria-label={'Delete ' + row.name} title="Delete" onClick={() => { setError(''); setRemoving(row); }}><Icon name="trash" size={16} /></button>
          </div>} />
      </div>
      <section className="panel op-section op-app-preview">
        <PanelHead title="Preview" description="How the avatar appears in the app's picker." />
        <article className="op-notice op-feature-preview">
          {editor.draft?.artwork?.kind === 'local'
            ? <span className="op-feature-icon"><Icon name="image" size={19} /></span>
            : <AvatarImage key={preview?.imageUrl} avatar={preview} className="op-feature-avatar" />}
          <h3>{editor.draft?.name || preview?.name || 'Nothing to preview yet'}</h3>
          <p>{editor.draft?.artwork?.kind === 'local' ? `Selected file: ${editor.draft.artwork.name}. Save to upload it.`
            : preview ? `${preview.category} · ${preview.status === 'Published' ? 'Shown in the app' : 'Hidden from the app'}` : 'Add an avatar to preview it here.'}</p>
        </article>
      </section>
    </div>}

    {editor.draft && <RecordForm title={editor.draft.id ? 'Edit avatar' : 'Add avatar'} values={editor.draft} fields={fields}
      onChange={editor.change} onSubmit={save} onClose={() => { editor.close(); setError(''); }}
      submitText={editor.draft.id ? 'Save avatar' : 'Add avatar'} error={error}>
      <ArtworkField imageUrl={editor.draft.imageUrl} artwork={editor.draft.artwork} onChange={editor.change} />
    </RecordForm>}
    {removing && <RecordForm title="Delete avatar" fields={[]} values={{}} error={error}
      description={`Delete ${removing.name}? Viewers using it will be asked to choose a new avatar.`}
      submitText="Delete avatar" submitTone="action-danger" onSubmit={remove} onClose={() => { setRemoving(null); setError(''); }} />}
  </>;
}
