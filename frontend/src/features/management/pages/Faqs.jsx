import { useState } from 'react';
import { dateTimeLabel } from 'shared/lib/formatters';
import { withoutRecord, withRecord } from 'shared/lib/records';
import DetailsDrawer, { Details, DetailsText } from 'shared/ui/DetailsDrawer';
import RowActions, { StateSwitch } from 'shared/ui/RowActions';
import { matches, RecordForm, RecordTable, SearchField, StateBadge, useDraft } from '../components/AdminUi';
import { BackendAccess, useBackendRecords } from '../components/BackendAccess';
import ConfirmDialog from '../components/ConfirmDialog';
import { issueTypes } from '../managementModel';
import { faqs as api } from '../managementRepository';

const fields = [
  ['name', 'Question', 'text', true, { maxLength: 240 }], ['type', 'Topic', issueTypes, true],
  ['state', 'App visibility', ['Draft', 'Published'], true],
  ['order', 'Display order', 'number', false, { min: 0, max: 999, help: 'The lowest number is shown first.' }],
  ['answer', 'Answer', 'textarea', true, { rows: 6, maxLength: 4000 }],
];
const pick = record => Object.fromEntries(fields.map(([key]) => [key, record[key]]));
const byOrder = rows => [...rows].sort((a, b) => a.order - b.order);

export default function Faqs({ heading, run }) {
  const backend = useBackendRecords(api.list, []);
  const { data, setData, ready } = backend;
  const editor = useDraft();
  const [query, setQuery] = useState('');
  const [action, setAction] = useState(null);
  const selected = action && data.find(faq => faq.id === action.id);
  const close = () => setAction(null);
  const open = (kind, faq) => () => setAction({ kind, id: faq.id });
  const edit = faq => () => { close(); editor.open(faq ? { id: faq.id, ...pick(faq) } : { name: '', answer: '', type: issueTypes[0], state: 'Published', order: data.length + 1 }); };
  const save = ({ id, ...values }, message) => run(async () => {
    const saved = await api.save(values, id);
    setData(list => withRecord(list, saved));
  }, message);

  /** Adds the website's questions that the app does not have yet, as drafts. */
  const addWebsiteFaqs = () => run(async () => {
    const { default: site } = await import('../data/siteContent.json');
    const known = new Set(data.map(faq => faq.name.trim().toLowerCase()));
    const missing = site.faqs.filter(faq => !known.has(faq.name.trim().toLowerCase()));
    if (!missing.length) return 0;
    try {
      for (const [index, { name, answer, type }] of missing.entries()) {
        await api.save({ name, answer, type: issueTypes.includes(type) ? type : 'Other', state: 'Draft', order: data.length + index + 1 });
      }
    } finally {
      await backend.refresh();
    }
    return missing.length;
  }, added => added ? `${added} ${added === 1 ? 'question' : 'questions'} added as drafts. Check and publish them.` : 'The app already has every question of the website.');

  return <>
    {heading({ action: ready && 'Add FAQ', onAction: edit() })}
    <BackendAccess backend={backend} label="FAQs" />
    {ready && <RecordTable title="Frequently asked questions" rows={byOrder(data).filter(faq => matches(query, [faq.name, faq.answer, faq.type]))}
      empty={data.length ? 'No FAQs match your search.' : 'No FAQs yet. Add one, or take those of the website.'}
      filters={<div className="op-filters">
        <SearchField label="Search FAQs" value={query} onChange={setQuery} placeholder="Search FAQs" />
        <button type="button" className="button secondary action-compact" onClick={addWebsiteFaqs}>Add website FAQs</button>
      </div>}
      columns={[
        ['Order', faq => faq.order],
        ['Question', faq => <strong>{faq.name}</strong>], ['Topic', faq => faq.type],
        ['In the app', faq => <StateSwitch on={faq.state === 'Published'} label={`Show “${faq.name}” in the app`} title={faq.state === 'Published' ? 'Hide' : 'Publish'}
          onChange={on => save({ id: faq.id, state: on ? 'Published' : 'Draft' }, on ? 'The question is shown in the app.' : 'The question is hidden from the app.')}>
          <StateBadge state={faq.state} /></StateSwitch>],
      ]}
      renderActions={faq => <RowActions name={faq.name} onView={open('view', faq)} onEdit={edit(faq)} onDelete={open('delete', faq)} />} />}
    {editor.draft && <RecordForm title={editor.draft.id ? 'Edit FAQ' : 'Add FAQ'} values={editor.draft} fields={fields} onChange={editor.change} onClose={editor.close}
      submitText={editor.draft.id ? 'Save FAQ' : 'Add FAQ'}
      onSubmit={async values => { if (await save({ ...values, order: Number(values.order) || 0 }, values.id ? 'FAQ saved.' : 'FAQ added.')) editor.close(); }} />}
    {selected && action.kind === 'view' && <DetailsDrawer title="FAQ" description={selected.type} onClose={close}
      actions={<button type="button" className="button primary" onClick={edit(selected)}>Edit FAQ</button>}>
      <div className="drawer-badges"><StateBadge state={selected.state} /></div>
      <DetailsText title={selected.name} text={selected.answer} />
      <Details title="FAQ details" fields={[['Topic', selected.type], ['Display order', selected.order], ['Added', dateTimeLabel(selected.createdAt)], ['Last changed', dateTimeLabel(selected.updatedAt)]]} />
    </DetailsDrawer>}
    {selected && action.kind === 'delete' && <ConfirmDialog title="Delete this FAQ?" name={selected.name} confirmText="Delete FAQ" onClose={close}
      onConfirm={() => run(async () => {
        await api.remove(selected.id);
        setData(list => withoutRecord(list, selected.id));
      }, 'FAQ deleted.')}>The question and its answer are removed. To keep them, hide the FAQ instead.</ConfirmDialog>}
  </>;
}
