import { useState } from 'react';
import { useDraft, Header, RecordForm, RecordTable, nameColumn, stateColumn } from '../components/AdminUi';

export default function Categories({ data, commit, titles }) {
  const editor = useDraft();
  const [error, setError] = useState('');
  const fields = [
    ['name', 'Category name', 'text', true], ['slug', 'URL slug', 'text', true, { pattern: '[a-z0-9]+(?:-[a-z0-9]+)*' }],
    ['order', 'Display order', 'number', true, { min: 1, max: 999 }], ['state', 'App visibility', ['Visible', 'Hidden'], true],
    ['description', 'Description', 'textarea'],
  ];
  async function save(draft) {
    const name = draft.name.trim();
    if (!name || data.categories.some(category => category.id !== draft.id && (category.slug === draft.slug || category.name.toLowerCase() === name.toLowerCase()))) {
      setError('Use a unique category name and URL slug.');
      return;
    }
    if (await commit('categories', { ...draft, name, order: Number(draft.order) })) { editor.close(); setError(''); }
  }
  return <>
    <Header title="Categories" description="Manage browse sections such as Movies, Web Series, and Originals." action="Add category"
      onAction={() => { setError(''); editor.open({ name: '', slug: '', description: '', order: data.categories.length + 1, state: 'Visible' }); }} />
    {error && <p className="editor-feedback" role="alert">{error}</p>}
    {editor.draft && <RecordForm title={editor.draft.id ? 'Edit category' : 'New category'} fields={fields} values={editor.draft}
      onChange={(key, value) => {
        editor.change(key, value);
        if (key === 'name' && !editor.draft.id && (!editor.draft.slug || editor.draft.slug === slugify(editor.draft.name))) editor.change('slug', slugify(value));
      }} onClose={() => { editor.close(); setError(''); }} onSubmit={save} />}
    <RecordTable title="Browse categories" rows={[...data.categories].sort((a, b) => a.order - b.order)} columns={[
      ['Order', row => row.order], nameColumn, ['Slug', row => row.slug], ['Published titles', row => titles.filter(title => title.categoryId === row.id && title.status === 'Published').length], stateColumn,
    ]} onEdit={row => { setError(''); editor.open(row); }} />
  </>;
}

const slugify = value => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
