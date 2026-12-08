import { useEffect, useState } from 'react';
import { useDraft, Header, Segments, RecordForm, PanelHead, RecordTable, Field, StateBadge, stateColumn } from '../components/AdminUi';
import { dateLabel, today } from 'shared/lib/formatters';

const companies = [
  ['name', 'Display name', 'text', true], ['legalName', 'Legal company name', 'text', true],
  ['email', 'Support email', 'email', true], ['phone', 'Support phone', 'tel'],
  ['website', 'Website', 'url'], ['address', 'Registered address', 'textarea'],
  ['summary', 'Company summary', 'textarea', true],
];
export default function CompanyInfo({ data, commit, legalOnly = false }) {
  const [section, setSection] = useState('Company profile');
  const editor = useDraft();
  const [profile, setProfile] = useState(data.company);
  const [error, setError] = useState('');
  const [previewId, setPreviewId] = useState(legalOnly ? 'privacy' : 'about');
  const visiblePages = legalOnly ? data.pages.filter(page => page.id !== 'about' && !/^about(?:\s|$)/i.test(page.name)) : data.pages;
  useEffect(() => { setProfile(data.company); }, [data.company]);
  const preview = editor.draft || visiblePages.find(page => page.id === previewId) || visiblePages[0];
  const fields = [
    ['name', 'Page title', 'text', true], ['state', 'Visibility', ['Draft', 'Published'], true],
    ['body', 'Page content', 'textarea', false, { rows: 12, placeholder: 'Paste the company-approved copy here.' }],
  ];
  async function savePage(draft) {
    if (!draft.name.trim() || (draft.state === 'Published' && !draft.body.trim())) {
      setError('Enter a page title and add the approved copy before publishing.');
      return;
    }
    if (await commit('pages', { ...draft, name: draft.name.trim(), updated: today() })) { setPreviewId(draft.id); editor.close(); setError(''); }
  }
  async function saveProfile(values) {
    const name = values.name.trim();
    const legalName = values.legalName.trim();
    if (!name || !legalName || !values.summary.trim()) { setError('Enter the display name, legal name, and company summary.'); return; }
    if (await commit('company', { ...values, name, legalName })) setError('');
  }
  return <>
    <Header title={legalOnly ? 'Legal Policies' : 'Company Info'} description={legalOnly
      ? 'Review and update approved terms, privacy, subscription, and refund policies.'
      : 'Edit the company profile and information pages in the app.'} />
    {!legalOnly && <Segments label="Company information sections" options={['Company profile', 'App pages']} value={section}
      onChange={value => { setSection(value); setError(''); }} />}
    {error && !editor.draft && <p className="editor-feedback" role="alert">{error}</p>}
    {!legalOnly && section === 'Company profile' ? <div className="op-split">
      <RecordForm title="Edit company profile" values={profile} fields={companies} onChange={(key, value) => setProfile(old => ({ ...old, [key]: value }))} onSubmit={saveProfile} />
      <section className="panel op-section op-app-preview">
        <PanelHead title="App profile preview" description="Company details shown on informational and support pages." />
        <div className="op-profile"><h3>{profile.name || 'Company name'}</h3><p>{profile.summary}</p>
          <dl><dt>Legal entity</dt><dd>{profile.legalName || '—'}</dd><dt>Support email</dt><dd>{profile.email || '—'}</dd>
            {profile.website && <><dt>Website</dt><dd>{profile.website}</dd></>}</dl></div>
      </section>
    </div> : <div className="op-split">
      <div>
        {editor.draft && <RecordForm title="Edit app page" fields={fields} values={editor.draft} onChange={editor.change}
          onClose={() => { editor.close(); setError(''); }} error={error} onSubmit={savePage} />}
        <RecordTable title={legalOnly ? 'Policy documents' : 'App information pages'} rows={visiblePages} columns={[['Page', row => <strong>{row.name}</strong>], stateColumn, ['Last edited', row => dateLabel(row.updated)]]}
          onEdit={row => { setError(''); setPreviewId(row.id); editor.open(row); }} />
      </div>
      <section className="panel op-section op-app-preview">
        <PanelHead title="App page preview" />
        {visiblePages.length > 0 && <Field label="Page to preview" type={visiblePages.map(page => [page.id, page.name])} value={preview?.id} onChange={value => { editor.close(); setError(''); setPreviewId(value); }} />}
        {preview && <article className="op-notice"><div className="section-header"><h3>{preview.name}</h3><StateBadge state={preview.state} /></div>
          <p className="op-app-copy">{preview.body || 'No copy yet. Add the approved text in the editor.'}</p></article>}
      </section>
    </div>}
  </>;
}
