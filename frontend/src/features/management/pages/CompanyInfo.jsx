import { useState } from 'react';
import { Header, PanelHead, RecordForm, Segments } from '../components/AdminUi';
import { BackendAccess, useBackendRecords } from '../components/BackendAccess';
import { loadCompany, saveCompany } from '../managementRepository';
import AppPages from './AppPages';

const fields = [
  ['name', 'Display name', 'text', true], ['legalName', 'Legal company name', 'text', true],
  ['email', 'Support email', 'email', true, { help: 'Also shown in Help & Support of the app.' }], ['phone', 'Support phone', 'tel'],
  ['website', 'Website', 'url'], ['address', 'Registered address', 'textarea', false, { rows: 3, maxLength: 600 }],
  ['summary', 'Company summary', 'textarea', true, { maxLength: 2000 }],
];

function CompanyProfile({ company, onSave }) {
  const [profile, setProfile] = useState(company);
  const [error, setError] = useState('');

  /** Puts the website's own details into the form; nothing is saved until the admin saves. */
  async function fillFromWebsite() {
    const { default: site } = await import('../data/siteContent.json');
    setProfile(old => ({ ...old, ...Object.fromEntries(Object.entries(site.company).filter(([, value]) => value)) }));
  }
  async function save(values) {
    if (!values.name.trim() || !values.legalName.trim() || !values.summary.trim()) {
      setError('Enter the display name, legal name, and company summary.');
      return;
    }
    await onSave(values);
  }
  return <div className="op-split">
    <RecordForm title="Edit company profile" values={profile} fields={fields} error={error} onSubmit={save}
      onChange={(key, value) => { setError(''); setProfile(old => ({ ...old, [key]: value })); }} submitText="Save profile">
      <button type="button" className="button secondary op-start" onClick={fillFromWebsite}>Use the website's details</button>
    </RecordForm>
    <section className="panel op-section op-app-preview">
      <PanelHead title="App profile preview" description="Company details shown on informational and support pages." />
      <div className="op-profile"><h3>{profile.name || 'Company name'}</h3><p>{profile.summary}</p>
        <dl>{[['Legal entity', profile.legalName], ['Support email', profile.email], ['Phone', profile.phone], ['Website', profile.website], ['Address', profile.address]]
          .map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl></div>
    </section>
  </div>;
}

/** Company Info (profile and `info` pages) and Legal Policies (`legal` pages with Terms & Conditions). */
export default function CompanyInfo({ page, run }) {
  const [section, setSection] = useState('Company profile');
  const company = useBackendRecords(loadCompany, {});
  if (page === 'Legal Policies') return <AppPages title="Legal Policies" group="legal" run={run}
    description="Terms, privacy, refund and other policies the app shows." />;
  return section === 'Company profile' ? <>
    <Header title="Company Info" description="The company profile and information pages of the app." />
    <Sections value={section} onChange={setSection} />
    {company.ready ? <CompanyProfile company={company.data} onSave={values => run(async () => company.setData(await saveCompany(values)), 'Company profile saved.')} />
      : <BackendAccess backend={company} label="the company profile" />}
  </> : <AppPages title="Company Info" group="info" run={run} description="The company profile and information pages of the app.">
    <Sections value={section} onChange={setSection} />
  </AppPages>;
}

const Sections = ({ value, onChange }) => <Segments label="Company information sections" options={['Company profile', 'App pages']} value={value} onChange={onChange} />;
