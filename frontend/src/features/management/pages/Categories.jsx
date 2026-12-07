import { useState } from 'react';
import Icon from 'shared/ui/Icon';
import './Categories.css';
import { useDraft, Header, RecordForm, SearchField, matches } from '../components/AdminUi';

export default function Categories({ data, commit, titles }) {
  const editor = useDraft();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [error, setError] = useState('');
  const fields = [
    ['name', 'Category name', 'text', true], ['slug', 'URL slug', 'text', true, { pattern: '[a-z0-9]+(?:-[a-z0-9]+)*' }],
    ['order', 'Display order', 'number', true, { min: 1, max: 999 }], ['state', 'App visibility', ['Visible', 'Hidden'], true],
    ['description', 'Description', 'textarea'],
  ];
  const rows = [...data.categories]
    .sort((a, b) => a.order - b.order)
    .filter(category => (filter === 'All' || category.state === filter) && matches(query, [category.name, category.slug, category.description]));
  const filtered = !!query.trim() || filter !== 'All';
  const publishedCounts = titles.reduce((result, title) => {
    if (title.categoryId && title.status === 'Published') result.set(title.categoryId, (result.get(title.categoryId) || 0) + 1);
    return result;
  }, new Map());
  async function save(draft) {
    const name = draft.name.trim();
    if (!name || data.categories.some(category => category.id !== draft.id && (category.slug === draft.slug || category.name.toLowerCase() === name.toLowerCase()))) {
      setError('Use a unique category name and URL slug.');
      return;
    }
    if (await commit('categories', { ...draft, name, order: Number(draft.order) })) { editor.close(); setError(''); }
  }
  return <div className="categories-page">
    <Header title="Categories" action="Add category"
      onAction={() => { setError(''); editor.open({ name: '', slug: '', description: '', order: data.categories.length + 1, state: 'Visible' }); }} />
    {error && <p className="editor-feedback" role="alert">{error}</p>}
    {editor.draft && <RecordForm title={editor.draft.id ? 'Edit category' : 'New category'} fields={fields} values={editor.draft}
      onChange={(key, value) => {
        editor.change(key, value);
        if (key === 'name' && !editor.draft.id && (!editor.draft.slug || editor.draft.slug === slugify(editor.draft.name))) editor.change('slug', slugify(value));
      }} onClose={() => { editor.close(); setError(''); }} onSubmit={save} />}
    <section className="panel categories-list" aria-label="Browse categories">
      <div className="categories-toolbar">
        <SearchField label="Search categories" placeholder="Search categories" value={query} onChange={setQuery} />
        <label className="select op-select">
          <select aria-label="Filter category visibility" value={filter} onChange={event => setFilter(event.target.value)}>
            <option value="All">All statuses</option><option>Visible</option><option>Hidden</option>
          </select>
          <Icon name="chevron" size={14} />
        </label>
        <p className="categories-count" aria-live="polite">{filtered ? `${rows.length} of ${data.categories.length}` : rows.length} {data.categories.length === 1 ? 'category' : 'categories'}</p>
      </div>
      {rows.length ? <table className="categories-table" role="table" aria-label="Browse categories">
        <thead role="rowgroup"><tr role="row">
          <th scope="col" role="columnheader">Order</th><th scope="col" role="columnheader">Category</th><th scope="col" role="columnheader">Published titles</th><th scope="col" role="columnheader">Status</th><th scope="col" role="columnheader">Actions</th>
        </tr></thead>
        <tbody role="rowgroup">{rows.map(row => <tr role="row" key={row.id}>
          <td role="cell" className="categories-order"><span>{row.order}</span></td>
          <th scope="row" role="rowheader" className="categories-name"><strong>{row.name}</strong><small>{row.slug}</small></th>
          <td role="cell" className="categories-published">{publishedCounts.get(row.id) || 0}<span aria-hidden="true" className="categories-mobile-label"> published</span></td>
          <td role="cell" className="categories-state"><span className="categories-status" data-visible={row.state === 'Visible'}>{row.state}</span></td>
          <td role="cell" className="categories-action"><button className="button secondary op-small" type="button" aria-label={`Edit ${row.name}`} onClick={() => { setError(''); editor.open(row); }}><Icon name="edit" size={14} />Edit</button></td>
        </tr>)}</tbody>
      </table> : <div className="categories-empty">
        <strong>{filtered ? 'No matching categories' : 'No categories yet'}</strong>
        {filtered ? <button type="button" className="button secondary op-small" onClick={() => { setQuery(''); setFilter('All'); }}>Clear filters</button> : <p>Add a category to organize your catalog.</p>}
      </div>}
    </section>
  </div>;
}

const slugify = value => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
