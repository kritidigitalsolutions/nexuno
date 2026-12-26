import { useState } from 'react';
import { ActionButton } from 'shared/ui/RowActions';
import { moveItem } from '../categoryLayout';
import { Field, RecordForm } from '../components/AdminUi';
import MoveControls from '../components/MoveControls';

const visibility = ['state', 'Visibility', [['Draft', 'Draft · hidden'], ['Published', 'Published · in the app']], true];
const pageFields = [
  ['name', 'Page title', 'text', true], visibility,
  ['group', 'Listed under', [['info', 'Company Info'], ['legal', 'Legal Policies']], true],
  ['order', 'Order', 'number', false, { min: 0, max: 999, help: 'The lowest number is shown first.' }],
  ['body', 'Page text', 'textarea', false, { rows: 16, maxLength: 60000, placeholder: 'Paste the approved text here.', help: 'An empty line starts a new paragraph.' }],
];
const termsFields = [
  ['name', 'Page title', 'text', true], visibility,
  ['version', 'Version', 'text', false, { maxLength: 20 }], ['effectiveDate', 'Effective date', 'text', false, { maxLength: 40 }],
  ['contactEmail', 'Contact email', 'email', false],
  ['intro', 'Introduction', 'textarea', false, { maxLength: 6000 }],
];
const pick = (page, fields) => Object.fromEntries(fields.map(([key]) => [key, page[key] ?? '']));

/** Numbered sections of Terms & Conditions. */
function SectionsField({ items, onChange }) {
  const change = (index, key, value) => onChange(items.map((item, position) => position === index ? { ...item, [key]: value } : item));
  return <fieldset className="page-sections op-wide">
    <legend>Sections</legend>
    {items.map((item, index) => <div className="page-section" key={index} role="group" aria-label={'Section ' + (index + 1)}>
      <div className="page-section-head"><strong>Section {index + 1}</strong>
        <div className="row-actions row-actions-inline">
          <MoveControls name={'section ' + (index + 1)} index={index} length={items.length} onMove={step => onChange(moveItem(items, index, step))} />
          <ActionButton label={`Remove section ${index + 1}`} title="Remove" icon="trash" onClick={() => onChange(items.filter((_, position) => position !== index))} />
        </div></div>
      <Field label="Heading" required value={item.title} onChange={value => change(index, 'title', value)} />
      <Field label="Text" type="textarea" required rows={4} value={item.text} onChange={value => change(index, 'text', value)} />
    </div>)}
    <button type="button" className="button secondary" onClick={() => onChange([...items, { title: '', text: '' }])}>Add section</button>
  </fieldset>;
}

/** Adds or edits a text page; Terms & Conditions have sections instead of one text. */
export default function AppPageEditor({ page, onSave, onClose }) {
  const terms = page.kind === 'terms';
  const fields = terms ? termsFields : pageFields;
  const [values, setValues] = useState(() => ({
    ...pick({ state: 'Draft', ...page }, fields), ...(terms && { items: page.items, footer: page.footer }),
  }));
  const [error, setError] = useState('');
  function change(key, value) {
    setError('');
    setValues(old => ({ ...old, [key]: value }));
  }
  async function save() {
    if (!values.name.trim()) { setError('Enter a page title.'); return; }
    if (values.state === 'Published' && !(terms ? values.items.length : values.body.trim())) { setError('Add the text before publishing.'); return; }
    await onSave(terms ? values : { ...values, order: Number(values.order) || 0 });
  }
  return <RecordForm title={page.id ? 'Edit page' : 'Add page'} description={page.id ? page.name : undefined} variant="drawer" fields={fields} values={values}
    onChange={change} onSubmit={save} onClose={onClose} error={error} submitText="Save page">
    {terms && <>
      <SectionsField items={values.items} onChange={items => change('items', items)} />
      <Field label="Closing text" type="textarea" maxLength={6000} value={values.footer} onChange={value => change('footer', value)} />
    </>}
  </RecordForm>;
}
