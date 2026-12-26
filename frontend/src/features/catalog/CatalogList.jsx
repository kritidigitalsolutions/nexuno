import Select from 'shared/ui/Select';
import { SummaryCard, SummaryGrid } from 'shared/ui/SummaryCard';
import './Catalog.css';
import { useEffect, useState } from 'react';
import Icon from 'shared/ui/Icon';
import { Badge, StatusBadge } from 'shared/ui/Badge';
import { byPriority, statuses, types } from './catalogModel';
import ConfirmDialog from 'features/management/components/ConfirmDialog';
import ContentTable from './components/ContentTable';
import PriorityDialog from './components/PriorityDialog';
import TitleDetails from './components/TitleDetails';
import TitlePlayer from './components/TitlePlayer';

function CatalogSummary({ titles, activeStatus, onChoose }) {
  const counts = titles.reduce((totals, title) => {
    totals.set(title.status, (totals.get(title.status) ?? 0) + 1);
    return totals;
  }, new Map());
  const cards = [
    { key: 'All statuses', label: 'Total catalog', count: titles.length, icon: 'layers' },
    { key: 'Published', label: 'Published', count: counts.get('Published') ?? 0, icon: 'check' },
    { key: 'Scheduled', label: 'Scheduled', count: counts.get('Scheduled') ?? 0, icon: 'calendar' },
    { key: 'Draft', label: 'Drafts', count: counts.get('Draft') ?? 0, icon: 'edit' },
  ];
  return <SummaryGrid label="Catalog totals">
    {cards.map(({ key, label, count, icon }) => <SummaryCard key={key}
      label={label} value={count.toLocaleString()} icon={icon}
      accessibleLabel={label + ': ' + count.toLocaleString() + (count === 1 ? ' title' : ' titles')}
      pressed={key === activeStatus} onClick={() => onChoose(key)} />)}
  </SummaryGrid>;
}

export default function CatalogList({
  recent, titles, categories, filter, setFilter, typeFilter = 'All types', setTypeFilter,
  categoryFilter = 'All categories', setCategoryFilter, query, setQuery, onBrowse, onEdit, onDelete, onPublish, onSetPriority,
}) {
  const [previewTitle, setPreviewTitle] = useState(null);
  const [titleAction, setTitleAction] = useState(null);
  const [issue, setIssue] = useState('');
  const [sort, setSort] = useState('newest');

  useEffect(() => {
    if (!previewTitle) return undefined;
    const onKeyDown = event => {
      if (event.key === 'Escape') setPreviewTitle(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewTitle]);

  const visibleTitles = titles.filter(title =>
    (filter === 'All statuses' || title.status === filter) &&
    (typeFilter === 'All types' || title.type === typeFilter) &&
    (categoryFilter === 'All categories' || title.categoryId === categoryFilter) &&
    [title.name, title.genre, title.language, title.type, title.tags, categories.find(category => category.id === title.categoryId)?.name]
      .some(value => String(value || '').toLowerCase().includes(query.trim().toLowerCase()))
  );

  const sortedTitles = [...visibleTitles].sort((first, second) => {
    const byName = String(first.name || '').localeCompare(String(second.name || ''), undefined, { sensitivity: 'base' });
    if (sort === 'name') return byName;
    if (sort === 'priority' && byPriority(first, second)) return byPriority(first, second);
    const firstDate = Date.parse(first.date);
    const secondDate = Date.parse(second.date);
    if (!Number.isFinite(firstDate) || !Number.isFinite(secondDate)) {
      return Number.isFinite(firstDate) ? -1 : Number.isFinite(secondDate) ? 1 : byName;
    }
    return (sort === 'oldest' ? firstDate - secondDate : secondDate - firstDate) || byName;
  });
  const hasFilters = Boolean(query.trim()) || filter !== 'All statuses' || typeFilter !== 'All types' || categoryFilter !== 'All categories';
  // The action keeps the id only: the title itself may change while the dialog is open.
  const actionTitle = titleAction && titles.find(title => title.id === titleAction.id);
  const open = kind => title => { setIssue(''); setTitleAction({ kind, id: title.id }); };
  const closeAction = () => setTitleAction(null);

  async function publish(title, status) {
    setIssue('');
    try {
      await onPublish(title, status);
    } catch (error) {
      setIssue(`${title.name} is ${status === 'Published' ? 'not published' : 'still in the app'}: ${error.message}`);
    }
  }

  function resetFilters(status = 'All statuses') {
    setQuery('');
    setFilter(status);
    setTypeFilter?.('All types');
    setCategoryFilter?.('All categories');
  }

  const sortedCategories = [...categories].sort((a, b) => a.order - b.order);

  return <>
    {!recent && <CatalogSummary titles={titles} activeStatus={hasFilters && filter === 'All statuses' ? null : filter} onChoose={resetFilters} />}
    {issue && <p className="editor-feedback" role="alert">{issue}</p>}
    <section className={recent ? 'panel catalog' : 'panel catalog catalog-library'} aria-label={recent ? undefined : 'Catalog titles'}>
      {recent && <div className="section-header">
        <div><h2>Recently updated</h2><p>The latest changes to your catalog</p></div>
        <button type="button" className="button secondary" onClick={onBrowse}>View library</button>
      </div>}
      {!recent && <div className="catalog-filters" role="group" aria-label="Catalog filters">
          <p className="sr-only" role="status">{'Showing ' + visibleTitles.length.toLocaleString() + ' of ' + titles.length.toLocaleString() + ' titles'}</p>
          <label className="search">
            <Icon name="search" />
            <input aria-label="Search titles" placeholder="Search titles, genres…" value={query} onChange={event => setQuery(event.target.value)} />
            {query && <button type="button" className="search-clear" aria-label="Clear search" onClick={() => setQuery('')}><Icon name="close" size={14} /></button>}
          </label>
          {setTypeFilter && <Select aria-label="Filter by type" value={typeFilter} onChange={event => setTypeFilter(event.target.value)}>
              {['All types', ...types].map(type => <option key={type}>{type}</option>)}
            </Select>}
          {setCategoryFilter && <Select aria-label="Filter by category" value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)}>
              <option value="All categories">All categories</option>
              {sortedCategories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
            </Select>}
          <Select aria-label="Filter by status" value={filter} onChange={event => setFilter(event.target.value)}>
              {['All statuses', ...statuses].map(status => <option key={status}>{status}</option>)}
            </Select>
          <Select aria-label="Sort titles" value={sort} onChange={event => setSort(event.target.value)}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="name">Title A–Z</option>
              <option value="priority">App priority</option>
            </Select>
          {hasFilters && <button type="button" className="button secondary catalog-reset" onClick={() => resetFilters()}>Reset filters</button>}
        </div>}
      <ContentTable
        titles={recent ? titles.slice(0, 4) : sortedTitles}
        categories={categories}
        onEdit={onEdit}
        onPreview={setPreviewTitle}
        onView={open('view')}
        onDelete={recent ? undefined : open('delete')}
        onPublish={recent ? undefined : publish}
        onPriority={recent ? undefined : open('priority')}
        compact={!recent} emptyMessage={recent || hasFilters ? undefined : 'No titles in your catalog yet.'}
      />
    </section>

    {actionTitle && titleAction.kind === 'priority' && <PriorityDialog title={actionTitle} titles={titles} onSave={onSetPriority} onClose={closeAction} />}
    {actionTitle && titleAction.kind === 'view' && <TitleDetails title={actionTitle} category={categories.find(category => category.id === actionTitle.categoryId)?.name}
      onEdit={() => { closeAction(); onEdit(actionTitle); }} onClose={closeAction} />}
    {actionTitle && titleAction.kind === 'delete' && <ConfirmDialog title="Delete title?" name={actionTitle.name} detail={actionTitle.type} confirmText="Delete title"
      onConfirm={() => onDelete(actionTitle)} onClose={closeAction}>
      The title, its episodes and its place in viewers’ lists and history are removed for good. To keep it, hide it from the app instead.</ConfirmDialog>}

    {previewTitle && <div className="modal-backdrop" role="presentation" onClick={event => { if (event.target === event.currentTarget) setPreviewTitle(null); }}>
      <div className="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="quick-preview-heading">
        <div className="modal-header">
          <div>
            <h2 id="quick-preview-heading">{previewTitle.name}</h2>
            <p>{[previewTitle.type, previewTitle.genre, previewTitle.language, previewTitle.rating].filter(Boolean).join(' · ')}</p>
          </div>
          <button type="button" className="icon-button" aria-label="Close preview" onClick={() => setPreviewTitle(null)}><Icon name="close" /></button>
        </div>
        <TitlePlayer title={previewTitle} />
        {previewTitle.synopsis && <p className="preview-synopsis">{previewTitle.synopsis}</p>}
        <div className="modal-meta">
          <StatusBadge status={previewTitle.status} />
          {previewTitle.access && <Badge>{previewTitle.access}</Badge>}
        </div>
        <div className="modal-footer">
          <button type="button" className="button secondary" onClick={() => setPreviewTitle(null)}>Close</button>
          <button type="button" className="button primary" onClick={() => { const target = previewTitle; setPreviewTitle(null); onEdit(target, 'Video & audio'); }}>Open in studio</button>
        </div>
      </div>
    </div>}
  </>;
}
