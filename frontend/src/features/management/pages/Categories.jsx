import { useState } from 'react';
import { dateTimeLabel } from 'shared/lib/formatters';
import { withoutRecord, withRecord } from 'shared/lib/records';
import DetailsDrawer, { Details, DetailsText, RecordList } from 'shared/ui/DetailsDrawer';
import RowActions, { ActionButton, StateSwitch } from 'shared/ui/RowActions';
import Select from 'shared/ui/Select';
import { SummaryCard, SummaryGrid } from 'shared/ui/SummaryCard';
import './Categories.css';
import { useDraft, Header, RecordForm, SearchField, matches, StateBadge } from '../components/AdminUi';
import { BackendAccess } from '../components/BackendAccess';
import ConfirmDialog from '../components/ConfirmDialog';
import MoveControls from '../components/MoveControls';
import { categoriesByPriority, categoryTitles, moveItem, pinnedTitles, publishedCategoryTitles } from '../categoryLayout';
import { categories as api, saveCategoryOrder } from '../managementRepository';
import CategoryTitles from './CategoryTitles';

const fields = [
  ['name', 'Category name', 'text', true, { minLength: 2, maxLength: 60 }],
  ['slug', 'URL slug', 'text', true, { pattern: '[a-z0-9]+(?:-[a-z0-9]+)*', help: 'Small letters, numbers and hyphens.' }],
  ['state', 'App visibility', ['Visible', 'Hidden'], true],
  ['description', 'Description', 'textarea', false, { rows: 3, maxLength: 300 }],
];
const slugify = value => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function CategoryDetails({ category, titles, onEdit, onPin, onClose }) {
  const all = categoryTitles(category, titles);
  const pinned = pinnedTitles(category, titles);
  return <DetailsDrawer title={category.name} description={`Position ${category.order} in the app`} onClose={onClose} actions={<>
    <button type="button" className="button secondary" onClick={onPin}>Pinned titles</button>
    <button type="button" className="button primary" onClick={onEdit}>Edit category</button></>}>
    <div className="drawer-badges"><StateBadge state={category.state} /></div>
    <Details title="Category" fields={[
      ['URL slug', category.slug], ['Position', category.order],
      ['Titles', all.length], ['Shown in the app', category.state === 'Visible' ? publishedCategoryTitles(category, titles).length : 'None, the category is hidden'],
      ['Added', dateTimeLabel(category.createdAt)], ['Last changed', dateTimeLabel(category.updatedAt)],
    ]} />
    <DetailsText title="Description" text={category.description} />
    <RecordList title="Titles in this category" icon="film" empty="No titles yet. Choose this category in the Content Library, or pin titles here."
      records={all.map(title => ({
        id: title.id, name: title.name, image: title.assets?.thumbnail?.url || title.assets?.poster?.url || '',
        lines: [[title.type, title.genre, title.language].filter(Boolean).join(' · '), pinned.includes(title) ? 'Pinned' : ''], badge: <StateBadge state={title.status} />,
      }))} />
  </DetailsDrawer>;
}

/** The app's home tabs and rows. The catalog is shared with the Content Library. */
export default function Categories({ catalog, run }) {
  const { titles, categories } = catalog.data;
  const editor = useDraft();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [action, setAction] = useState(null);
  const [pendingOrder, setPendingOrder] = useState(null);
  const [savingOrder, setSavingOrder] = useState(false);
  const [error, setError] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const saved = categoriesByPriority(categories);
  const byId = new Map(saved.map(category => [category.id, category]));
  const activeOrder = pendingOrder || saved.map(category => category.id);
  const ordered = activeOrder.map((id, index) => ({ ...byId.get(id), order: index + 1 }));
  const filtered = Boolean(query.trim()) || filter !== 'All';
  const rows = ordered.filter(category => (filter === 'All' || category.state === filter) &&
    (!query.trim() || matches(query, [category.name, category.slug, category.description])));
  const visibleCount = saved.filter(category => category.state === 'Visible').length;
  const selected = action && ordered.find(category => category.id === action.id);
  const close = () => setAction(null);
  const open = (kind, category) => () => setAction({ kind, id: category.id });

  const setCategories = update => catalog.setData(current => ({ ...current, categories: update(current.categories) }));
  const save = (values, id, message) => run(async () => {
    const category = await api.save(values, id);
    setCategories(list => withRecord(list, category));
  }, message);

  function edit(category) {
    setError('');
    close();
    editor.open(category || { name: '', slug: '', description: '', state: 'Visible' });
  }
  function changeField(key, value) {
    setError('');
    editor.change(key, value);
    if (key === 'name' && !editor.draft.id && editor.draft.slug === slugify(editor.draft.name)) editor.change('slug', slugify(value));
  }
  async function submit({ id, name, slug, description, state }) {
    if (saved.some(category => category.id !== id && (category.slug === slug || category.name.toLowerCase() === name.trim().toLowerCase()))) {
      setError('Use a unique category name and URL slug.');
      return;
    }
    if (await save({ name: name.trim(), slug, description, state }, id, id ? 'Category saved.' : 'Category added.')) editor.close();
  }
  function reorder(row, step) {
    const next = moveItem(activeOrder, activeOrder.indexOf(row.id), step);
    setPendingOrder(next.every((id, index) => id === saved[index].id) ? null : next);
    setAnnouncement(`${row.name} moved to position ${next.indexOf(row.id) + 1}.`);
  }
  async function saveOrder() {
    setSavingOrder(true);
    if (await run(async () => {
      const reordered = await saveCategoryOrder(pendingOrder);
      setCategories(() => reordered);
    }, 'Category order saved.')) setPendingOrder(null);
    setSavingOrder(false);
  }

  if (!catalog.ready) return <><Header title="Categories" description="The tabs and rows of titles on the app's home." /><BackendAccess backend={catalog} label="categories" /></>;
  return <div className="categories-page">
    <Header title="Categories" description="The tabs and rows of titles on the app's home." action={!pendingOrder && 'Add category'} onAction={() => edit()} />
    <SummaryGrid columns={3} label="Category totals">
      <SummaryCard label="Total categories" value={saved.length} icon="layers" />
      <SummaryCard label="Visible categories" value={visibleCount} icon="eye" />
      <SummaryCard label="Hidden categories" value={saved.length - visibleCount} icon="tag" tone="neutral" />
    </SummaryGrid>
    <span className="sr-only" role="status">{announcement}</span>
    <div className="categories-workspace">
      <section className="panel categories-list" aria-label="Browse categories">
        <div className="categories-list-heading">
          <div><h2>Order in the app</h2><p>Position 1 appears first. Hidden categories are left out of the app.</p></div>
          {pendingOrder && <div className="categories-save-actions">
            <button type="button" className="button secondary action-compact" disabled={savingOrder} onClick={() => { setPendingOrder(null); setAnnouncement('Order changes discarded.'); }}>Discard</button>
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
            <th scope="col" role="columnheader">Position</th><th scope="col" role="columnheader">Category</th><th scope="col" role="columnheader">Published titles</th><th scope="col" role="columnheader">In the app</th><th scope="col" role="columnheader">Actions</th>
          </tr></thead>
          <tbody role="rowgroup">{rows.map(row => <tr role="row" key={row.id}>
            <td role="cell" className="categories-order"><span className="category-rank">{row.order}</span>
              <MoveControls name={row.name} index={row.order - 1} length={ordered.length} disabled={filtered || savingOrder} onMove={step => reorder(row, step)} />
            </td>
            <th scope="row" role="rowheader" className="categories-name"><strong>{row.name}</strong>
              <small>{[row.slug, pinnedTitles(row, titles).length > 0 && pinnedTitles(row, titles).length + ' pinned'].filter(Boolean).join(' · ')}</small></th>
            <td role="cell" className="categories-published">{publishedCategoryTitles(row, titles).length}<span aria-hidden="true" className="categories-mobile-label"> published</span></td>
            <td role="cell" className="categories-state"><StateSwitch on={row.state === 'Visible'} label={`Show ${row.name} in the app`} title={row.state === 'Visible' ? 'Hide' : 'Show'} disabled={Boolean(pendingOrder)}
              onChange={on => save({ state: on ? 'Visible' : 'Hidden' }, row.id, on ? `${row.name} is shown in the app.` : `${row.name} is hidden from the app.`)}><StateBadge state={row.state} /></StateSwitch></td>
            <td role="cell" className="categories-action">{!pendingOrder && <RowActions name={row.name} onView={open('view', row)} onEdit={() => edit(byId.get(row.id))} onDelete={open('delete', row)}>
              <ActionButton label={'Pin titles in ' + row.name} title="Pinned titles" icon="layers" onClick={open('titles', row)} />
            </RowActions>}</td>
          </tr>)}</tbody>
        </table> : <div className="categories-empty">
          <strong>{filtered ? 'No matching categories' : 'No categories yet'}</strong>
          {filtered ? <button type="button" className="button secondary action-compact" onClick={() => { setQuery(''); setFilter('All'); }}>Clear filters</button> : <p>Add a category to organize your catalog.</p>}
        </div>}
      </section>
    </div>
    {editor.draft && <RecordForm title={editor.draft.id ? 'Edit category' : 'New category'} fields={fields} values={editor.draft}
      onChange={changeField} onClose={editor.close} error={error} onSubmit={submit} submitText={editor.draft.id ? 'Save category' : 'Add category'} />}
    {selected && action.kind === 'view' && <CategoryDetails category={selected} titles={titles} onEdit={() => edit(byId.get(selected.id))} onPin={open('titles', selected)} onClose={close} />}
    {selected && action.kind === 'titles' && <CategoryTitles category={selected} titles={titles} onClose={close}
      onSave={async ids => { if (await save({ curatedTitleIds: ids }, selected.id, 'Pinned titles saved.')) close(); }} />}
    {selected && action.kind === 'delete' && <ConfirmDialog title="Delete this category?" name={selected.name} detail={selected.slug} confirmText="Delete category" onClose={close}
      onConfirm={() => run(async () => {
        await api.remove(selected.id);
        setCategories(list => withoutRecord(list, selected.id));
        catalog.refresh();
      }, 'Category deleted.')}>Its titles stay in the Content Library without a category. To keep the category, hide it instead.</ConfirmDialog>}
  </div>;
}
