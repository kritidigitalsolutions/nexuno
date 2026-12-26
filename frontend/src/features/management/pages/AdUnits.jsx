import { useState } from 'react';
import { dateTimeLabel } from 'shared/lib/formatters';
import { withoutRecord, withRecord } from 'shared/lib/records';
import DetailsDrawer, { Details } from 'shared/ui/DetailsDrawer';
import RowActions, { StateSwitch } from 'shared/ui/RowActions';
import { Filters, Header, matches, RecordForm, RecordTable, StateBadge, useDraft } from '../components/AdminUi';
import { BackendAccess, useBackendRecords } from '../components/BackendAccess';
import ConfirmDialog from '../components/ConfirmDialog';
import { adFormats, adPlacements, adPlatforms } from '../managementModel';
import { adUnits as api } from '../managementRepository';

const fields = [
  ['name', 'Name', 'text', true, { maxLength: 80, placeholder: 'Home banner, Android' }],
  ['platform', 'Platform', adPlatforms, true], ['format', 'Ad format', adFormats, true], ['placement', 'Where it is shown', adPlacements, true],
  ['unitId', 'Ad unit ID', 'text', false, { maxLength: 80, placeholder: 'ca-app-pub-…/…', help: 'Copy it from Google AdMob. Needed before the ad can be turned on.' }],
  ['state', 'Status', [['Inactive', 'Off'], ['Active', 'On']], true],
];
const pick = record => Object.fromEntries(fields.map(([key]) => [key, record[key]]));
const blank = { name: '', platform: 'Android', format: 'Banner', placement: 'Home', unitId: '', state: 'Inactive' };

/** The Google AdMob units the app asks for with GET /api/app/ads. */
export default function AdUnits({ run }) {
  const backend = useBackendRecords(api.list, []);
  const { data, setData, ready } = backend;
  const editor = useDraft();
  const [query, setQuery] = useState('');
  const [platform, setPlatform] = useState('All');
  const [action, setAction] = useState(null);
  const selected = action && data.find(unit => unit.id === action.id);
  const close = () => setAction(null);
  const open = (kind, unit) => () => setAction({ kind, id: unit.id });
  const edit = unit => () => { close(); editor.open(unit ? { id: unit.id, ...pick(unit) } : blank); };
  const save = ({ id, ...values }, message) => run(async () => {
    const saved = await api.save(values, id);
    setData(list => withRecord(list, saved));
  }, message);
  const rows = data.filter(unit => (platform === 'All' || unit.platform === platform) && matches(query, [unit.name, unit.format, unit.placement, unit.unitId]));

  return <>
    <Header title="Google AdMob" description="The ads of the mobile app: where each one is shown, and whether it is on." action={ready && 'Add ad unit'} onAction={edit()} />
    <BackendAccess backend={backend} label="ad units" />
    {ready && <RecordTable title="Ad units" rows={rows} empty={data.length ? 'No ad units match the current filters.' : 'No ad units yet. Create them in Google AdMob, then add their IDs here.'}
      filters={<Filters query={query} onSearch={setQuery} filter={platform} onFilter={setPlatform} states={adPlatforms} searchLabel="Search ad units" placeholder="Search ad units" statusLabel="Filter platform" allLabel="All platforms" />}
      columns={[
        ['Name', unit => <strong>{unit.name}</strong>], ['Platform', unit => unit.platform], ['Format', unit => unit.format], ['Placement', unit => unit.placement],
        ['Ad unit ID', unit => unit.unitId || 'Not set'],
        ['Status', unit => <StateSwitch on={unit.state === 'Active'} label={`Turn on ${unit.name}`} title={unit.state === 'Active' ? 'Turn off' : 'Turn on'}
          onChange={on => save({ id: unit.id, state: on ? 'Active' : 'Inactive' }, `${unit.name} is ${on ? 'on' : 'off'}.`)}><StateBadge state={unit.state} /></StateSwitch>],
      ]}
      renderActions={unit => <RowActions name={unit.name} onView={open('view', unit)} onEdit={edit(unit)} onDelete={open('delete', unit)} />} />}
    {editor.draft && <RecordForm title={editor.draft.id ? 'Edit ad unit' : 'Add ad unit'} values={editor.draft} fields={fields} onChange={editor.change} onClose={editor.close}
      submitText={editor.draft.id ? 'Save ad unit' : 'Add ad unit'}
      onSubmit={async values => { if (await save(values, values.id ? 'Ad unit saved.' : 'Ad unit added.')) editor.close(); }} />}
    {selected && action.kind === 'view' && <DetailsDrawer title={selected.name} description="Google AdMob ad unit" onClose={close}
      actions={<button type="button" className="button primary" onClick={edit(selected)}>Edit ad unit</button>}>
      <div className="drawer-badges"><StateBadge state={selected.state} /></div>
      <Details title="Ad unit" fields={[['Platform', selected.platform], ['Ad format', selected.format], ['Where it is shown', selected.placement], ['Ad unit ID', selected.unitId],
        ['Added', dateTimeLabel(selected.createdAt)], ['Last changed', dateTimeLabel(selected.updatedAt)]]} />
    </DetailsDrawer>}
    {selected && action.kind === 'delete' && <ConfirmDialog title="Delete this ad unit?" name={selected.name} detail={selected.unitId || 'No ad unit ID'} confirmText="Delete ad unit" onClose={close}
      onConfirm={() => run(async () => {
        await api.remove(selected.id);
        setData(list => withoutRecord(list, selected.id));
      }, 'Ad unit deleted.')}>The app stops showing this ad. The unit in your AdMob account is not touched.</ConfirmDialog>}
  </>;
}
