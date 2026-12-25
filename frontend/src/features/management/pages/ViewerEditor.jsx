import { useState } from 'react';
import { today } from 'shared/lib/formatters';
import { Field, RecordForm } from '../components/AdminUi';
import { profileTypes, viewerCountries, viewerLanguages } from '../viewerRepository';
import useViewer from './useViewer';
import ViewerPlanEditor from './ViewerPlanEditor';
import ViewerSubscription from './ViewerSubscription';

const fieldsFor = viewer => [
  ['name', 'Full name', 'text', true, { autoComplete: 'off', minLength: 2, maxLength: 80 }],
  ['email', 'Email address', 'email', false, { autoComplete: 'off', maxLength: 254, placeholder: 'name@example.com' }],
  ['countryCode', 'Country code', 'text', false, { autoComplete: 'off', maxLength: 5, placeholder: '+91', pattern: '\\+[1-9][0-9]{0,3}', title: 'A plus sign and the code, for example +91' }],
  ['mobileNumber', 'Mobile number', 'tel', false, { autoComplete: 'off', maxLength: 20, help: 'The user signs in with a code sent to this mobile number or email.' }],
  // The backend has no "no country": it can only be left empty while it was never set.
  ['country', 'Country', viewer.country ? viewerCountries : [['', 'Not set'], ...viewerCountries]],
  ['dateOfBirth', 'Date of birth', 'date', false, { max: today() }],
  ['language', 'App language', viewerLanguages],
  ['state', 'Account status', ['Active', 'Suspended'], false, { help: 'Suspended blocks the account and signs it out everywhere.' }],
];

/** Only what the admin changed, in the shape of PATCH /admin/users/:id. */
function changesOf(viewer, edits) {
  const { profiles = {}, countryCode, mobileNumber, ...details } = edits;
  const changes = Object.fromEntries(Object.entries(details).filter(([key, value]) => value.trim() !== viewer[key]));
  const mobile = (mobileNumber ?? viewer.mobileNumber).trim();
  const code = (countryCode ?? viewer.countryCode).trim();
  if (mobile !== viewer.mobileNumber || (mobile && code !== viewer.countryCode)) {
    Object.assign(changes, { mobile }, code && { countryCode: code });
  }
  const changedProfiles = viewer.profiles.flatMap(({ id, ...profile }) => {
    const changed = Object.entries(profiles[id] ?? {}).filter(([key, value]) => value.trim() !== profile[key]);
    return changed.length ? [{ id, ...Object.fromEntries(changed) }] : [];
  });
  return changedProfiles.length ? { ...changes, profiles: changedProfiles } : changes;
}

/** Users → Edit: account details, profiles and plan of a viewer in the backend. */
export default function ViewerEditor({ account, data, commit, onClose, onSignIn }) {
  const { viewer, error, retry } = useViewer(account.id, onSignIn);
  const [edits, setEdits] = useState({});
  const [planEditor, setPlanEditor] = useState(null);
  const change = (key, value) => setEdits(old => ({ ...old, [key]: value }));
  const changeProfile = (id, key, value) => change('profiles', { ...edits.profiles, [id]: { ...edits.profiles?.[id], [key]: value } });

  async function save() {
    const changes = changesOf(viewer, edits);
    if (!Object.keys(changes).length || await commit('edit', { id: account.id, changes }, 'User details saved.')) onClose();
  }

  return <>
    <RecordForm title="Edit user" variant="drawer" description="Update account details, profiles, plan and access."
      fields={viewer ? fieldsFor(viewer) : []} values={{ ...viewer, ...edits }} onChange={change}
      readOnly={!viewer} onClose={onClose} onSubmit={save}>
      {viewer ? <>
        <section className="viewer-editor-profiles op-wide" aria-label="Profiles">
          <h3>Profiles</h3>
          {viewer.profiles.map(profile => <div className="viewer-editor-profile" key={profile.id}>
            <Field label={profile.isMain ? 'Main profile name' : 'Profile name'} required minLength={2} maxLength={80} autoComplete="off"
              value={edits.profiles?.[profile.id]?.name ?? profile.name} onChange={value => changeProfile(profile.id, 'name', value)} />
            <Field label="Type" type={profileTypes} aria-label={'Type of ' + (profile.name || 'profile')}
              value={edits.profiles?.[profile.id]?.type ?? profile.type} onChange={value => changeProfile(profile.id, 'type', value)} />
          </div>)}
        </section>
        <ViewerSubscription accountId={account.id} data={data}
          onManage={viewer.state === 'Active' ? subscription => setPlanEditor({ subscription }) : undefined} />
      </> : error ? <div className="op-wide editor-feedback" role="alert">{error} <button className="text-button" type="button" onClick={retry}>Try again</button></div>
        : <p className="op-wide" role="status">Loading account…</p>}
    </RecordForm>
    {planEditor && <ViewerPlanEditor account={account} data={data} subscription={planEditor.subscription}
      commit={commit} onClose={() => setPlanEditor(null)} />}
  </>;
}
