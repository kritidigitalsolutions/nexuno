import Select from 'shared/ui/Select';
import { useRef, useState } from 'react';
import Icon from 'shared/ui/Icon';
import { SummaryCard, SummaryGrid } from 'shared/ui/SummaryCard';
import './Categories.css';
import { useDraft, Header, RecordForm, SearchField, matches, StateBadge } from '../components/AdminUi';
import { assignCategoryPriorities, categoriesByPriority, categoryTitles, moveItem, publishedCategoryTitles } from '../categoryLayout';
import CategoryContent, { MoveControls } from './CategoryContent';
import CategoryTitleDrawer from './CategoryTitleDrawer';

export default function Categories({ data, commit, titles }) {
  const editor = useDraft();
  const arrangeTrigger = useRef(null);
  const [query, setQuery] = useState('');
  const [arranging, setArranging] = useState(false);
  const [filter, setFilter] = useState('All');
  const [pendingOrder, setPendingOrder] = useState(null);
  const [savingOrder, setSavingOrder] = useState(false);
  const [error, setError] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const saved = categoriesByPriority(data.categories);
  const byId = new Map(saved.map(category => [category.id, category]));
  const activeOrder = pendingOrder || saved.map(category => category.id);
  const ordered = activeOrder.map((id, index) => ({ ...byId.get(id), order: index + 1 }));
  const filtered = Boolean(query.trim()) || filter !== 'All';
  const rows = ordered.filter(category => (filter === 'All' || category.state === filter) &&
    (!query.trim() || matches(query, [category.name, category.slug, category.description])));
  const visibleCount = saved.filter(category => category.state === 'Visible').length;
  const draft = editor.draft;
  const fields = [
    ['name', 'Category name', 'text', true], ['slug', 'URL slug', 'text', true, { pattern: '[a-z0-9]+(?:-[a-z0-9]+)*' }],
    ['state', 'App visibility', ['Visible', 'Hidden'], true],
    ['contentMode', 'Content source', [['automatic', 'Use assigned titles'], ['manual', 'Choose and order titles']], true],
    ['description', 'Description', 'textarea', false, { rows: 2 }],
  ];
  function open(category, arrange = false) {
    setError('');
    setArranging(arrange);
    if (arrange) {
      editor.open({ ...category, contentMode: 'manual', titleIds: categoryTitles(category, titles).map(title => title.id) });
      return;
    }
    editor.open(category ? { ...category, contentMode: category.contentMode || 'automatic' }
      : { name: '', slug: '', description: '', order: Math.max(0, ...saved.map(row => Number(row.order) || 0)) + 1, state: 'Visible', contentMode: 'automatic' });
  }
  function changeField(key, value) {
    if (key === 'contentMode' && value === 'manual' && !Array.isArray(draft.titleIds)) {
      editor.change('titleIds', categoryTitles(draft, titles).map(title => title.id));
    }
    editor.change(key, value);
    if (key === 'name' && !draft.id && (!draft.slug || draft.slug === slugify(draft.name))) editor.change('slug', slugify(value));
  }
  async function save(draftToSave) {
    const name = draftToSave.name.trim();
    const slug = draftToSave.slug.trim();
    if (!name || !slug || saved.some(category => category.id !== draftToSave.id &&
      (category.slug === slug || category.name.toLowerCase() === name.toLowerCase()))) {
      setError('Use a unique category name and URL slug.');
      return;
    }
    const { titleIds, ...settings } = draftToSave;
    if (await commit('categories', { ...settings, name, slug, titleIds: settings.contentMode === 'manual' ? titleIds || [] : [] }, 'Category saved.')) {
      editor.close();
      setError('');
      return true;
    }
    return false;
  }
  function reorder(row, step) {
    const next = moveItem(activeOrder, activeOrder.indexOf(row.id), step);
    const savedIds = saved.map(category => category.id);
    setPendingOrder(next.every((id, index) => id === savedIds[index]) ? null : next);
    setAnnouncement(row.name + ' moved to priority ' + (next.indexOf(row.id) + 1) + '.');
  }
  async function saveOrder() {
    if (!pendingOrder || savingOrder) return;
    setError('');
    setSavingOrder(true);
    try {
      assignCategoryPriorities(saved, pendingOrder);
      if (await commit('categoryOrder', { categoryIds: pendingOrder }, 'Category order saved.')) {
        setPendingOrder(null);
        setAnnouncement('Category order saved.');
      }
    } catch (issue) {
      setError(issue.message);
    } finally {
      setSavingOrder(false);
    }
  }
  return <div className="categories-page">
    <Header title="Categories" description="Manage the categories and titles shown in the app." action={!pendingOrder ? 'Add category' : undefined} onAction={() => open()} />
    <SummaryGrid columns={3} label="Category totals">
      <SummaryCard label="Total categories" value={saved.length} icon="layers" />
      <SummaryCard label="Visible categories" value={visibleCount} icon="eye" />
      <SummaryCard label="Hidden categories" value={saved.length - visibleCount} icon="tag" tone="neutral" />
    </SummaryGrid>
    {error && !draft && <p className="editor-feedback" role="alert">{error}</p>}
    <span className="sr-only" role="status">{announcement}</span>
    {draft && arranging && <CategoryTitleDrawer key={draft.id} category={draft} titles={titles} returnFocus={arrangeTrigger.current}
      selected={categoryTitles(draft, titles)} onChange={ids => editor.change('titleIds', ids)}
      onClose={() => { editor.close(); setError(''); }} onSave={() => save(draft)} />}
    {draft && !arranging && <RecordForm title={draft.id ? 'Edit category' : 'New category'} fields={fields} values={draft}
      onChange={changeField} onClose={() => { editor.close(); setError(''); }} error={error} onSubmit={save}>
      {draft.contentMode === 'manual' ? <CategoryContent key={draft.id || 'new'} titles={titles}
        selected={categoryTitles(draft, titles)} onChange={ids => editor.change('titleIds', ids)} />
        : <p className="categories-content-note op-wide">Titles assigned to this category appear automatically once published.</p>}
    </RecordForm>}
    <div className="categories-workspace">
      <section className="panel categories-list" aria-label="Browse categories">
        <div className="categories-list-heading">
          <div><h2>Display priority</h2><p>Priority 1 appears first. Set a category to Hidden to exclude it from the app layout.</p></div>
          {pendingOrder && <div className="categories-save-actions">
            <button type="button" className="button secondary action-compact" disabled={savingOrder} onClick={() => { setPendingOrder(null); setAnnouncement('Order changes discarded.'); setError(''); }}>Discard</button>
            <button type="button" className="button primary action-compact" disabled={savingOrder} onClick={saveOrder}>{savingOrder ? 'Saving…' : 'Save order'}</button>
          </div>}
        </div>
        <div className="categories-toolbar">
          <SearchField label="Search categories" placeholder="Search categories" value={query} onChange={setQuery} />
          <Select className="op-select" aria-label="Filter category visibility" value={filter} onChange={event => setFilter(event.target.value)}>
              <option value="All">All statuses</option><option>Visible</option><option>Hidden</option>
            </Select>
          <p className="categories-count" aria-live="polite">{filtered ? rows.length + ' of ' + saved.length : rows.length} {saved.length === 1 ? 'category' : 'categories'}</p>
        </div>
        {filtered && <p className="categories-filter-note">Clear filters to change the order.</p>}
        {rows.length ? <table className="categories-table" role="table" aria-label="Browse categories">
          <thead role="rowgroup"><tr role="row">
            <th scope="col" role="columnheader">Priority</th><th scope="col" role="columnheader">Category</th><th scope="col" role="columnheader">Published titles</th><th scope="col" role="columnheader">Status</th><th scope="col" role="columnheader">Actions</th>
          </tr></thead>
          <tbody role="rowgroup">{rows.map(row => <tr role="row" key={row.id}>
            <td role="cell" className="categories-order"><span className="category-rank">{row.order}</span>
              <MoveControls name={row.name} index={row.order - 1} length={ordered.length} disabled={filtered || savingOrder || Boolean(draft)}
                onMove={step => reorder(row, step)} />
            </td>
            <th scope="row" role="rowheader" className="categories-name"><strong>{row.name}</strong><small>{row.contentMode === 'manual' ? 'Curated' : 'Automatic'} · {row.slug}</small></th>
            <td role="cell" className="categories-published">{publishedCategoryTitles(row, titles).length}<span aria-hidden="true" className="categories-mobile-label"> published</span></td>
            <td role="cell" className="categories-state"><StateBadge state={row.state} /></td>
            <td role="cell" className="categories-action"><div className="category-action-group row-actions">
              <button className="icon-button" type="button" aria-label={'Arrange titles in ' + row.name} title="Arrange titles"
                disabled={Boolean(pendingOrder || (draft && !arranging))} onClick={event => { arrangeTrigger.current = event.currentTarget; open(byId.get(row.id), true); }}><Icon name="layers" size={14} /></button>
              <button className="icon-button" type="button" aria-label={'Edit ' + row.name} title="Edit category"
                disabled={Boolean(pendingOrder)} onClick={() => open(byId.get(row.id))}><Icon name="edit" size={14} /></button>
            </div></td>
          </tr>)}</tbody>
        </table> : <div className="categories-empty">
          <strong>{filtered ? 'No matching categories' : 'No categories yet'}</strong>
          {filtered ? <button type="button" className="button secondary action-compact" onClick={() => { setQuery(''); setFilter('All'); }}>Clear filters</button> : <p>Add a category to organize your catalog.</p>}
        </div>}
      </section>
    </div>
  </div>;
}

const slugify = value => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
