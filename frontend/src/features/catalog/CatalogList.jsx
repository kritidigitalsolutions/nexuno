import './Catalog.css';
import { useEffect, useState } from 'react';
import Icon from 'shared/ui/Icon';
import { StatusBadge } from 'shared/ui/Badge';
import { statuses, types } from './catalogModel';
import { MediaPreview } from './components/AssetPreview';
import ContentTable from './components/ContentTable';
import TitleActionDialog from './components/TitleActionDialog';

function titleSources(title) {
  if (!title) return [];
  const episodeSources = title.type === 'Series'
    ? (title.episodes || []).filter(episode => episode.video).map(episode => [episode.id, `S${episode.season} E${episode.number} · ${episode.name || 'Episode'}`, episode.video])
    : [];
  return [
    ...episodeSources,
    title.assets?.main && ['main', 'Main video', title.assets.main],
    title.assets?.trailer && ['trailer', 'Trailer', title.assets.trailer],
    title.assets?.preview && ['preview', 'Preview clip', title.assets.preview],
  ].filter(Boolean);
}

function CatalogSummary({ titles, activeStatus, onChoose }) {
  const counts = titles.reduce((totals, title) => {
    totals.set(title.status, (totals.get(title.status) ?? 0) + 1);
    return totals;
  }, new Map());
  const cards = [
    { key: 'All statuses', label: 'Total catalog', count: titles.length, icon: 'layers', tone: 'total' },
    { key: 'Published', label: 'Published', count: counts.get('Published') ?? 0, icon: 'check', tone: 'published' },
    { key: 'Scheduled', label: 'Scheduled', count: counts.get('Scheduled') ?? 0, icon: 'calendar', tone: 'scheduled' },
    { key: 'Draft', label: 'Drafts', count: counts.get('Draft') ?? 0, icon: 'edit', tone: 'draft' },
  ];
  return <div className="catalog-summary" role="group" aria-label="Catalog totals">
    {cards.map(({ key, label, count, icon, tone }) => <button type="button" key={key}
      className={'panel catalog-stat catalog-stat-' + tone}
      aria-label={label + ': ' + count.toLocaleString() + (count === 1 ? ' title' : ' titles')}
      aria-pressed={key === activeStatus} onClick={() => onChoose(key)}>
      <span className="catalog-stat-icon"><Icon name={icon} size={16} /></span>
      <span className="catalog-stat-copy"><span>{label}</span><strong>{count.toLocaleString()}</strong></span>
      <Icon name="arrowRight" size={14} />
    </button>)}
  </div>;
}

export default function CatalogList({
  recent, titles, categories, filter, setFilter, typeFilter = 'All types', setTypeFilter,
  categoryFilter = 'All categories', setCategoryFilter, query, setQuery, onBrowse, onEdit, onDelete,
}) {
  const [previewTitle, setPreviewTitle] = useState(null);
  const [titleAction, setTitleAction] = useState(null);
  const [previewSource, setPreviewSource] = useState('');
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
    const firstDate = Date.parse(first.date);
    const secondDate = Date.parse(second.date);
    if (!Number.isFinite(firstDate) || !Number.isFinite(secondDate)) {
      return Number.isFinite(firstDate) ? -1 : Number.isFinite(secondDate) ? 1 : byName;
    }
    return (sort === 'oldest' ? firstDate - secondDate : secondDate - firstDate) || byName;
  });
  const hasFilters = Boolean(query.trim()) || filter !== 'All statuses' || typeFilter !== 'All types' || categoryFilter !== 'All categories';
  const sources = titleSources(previewTitle);
  const activeSource = sources.find(([id]) => id === previewSource) || sources[0];

  function openPreview(title) {
    setPreviewTitle(title);
    setPreviewSource('');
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
          {setTypeFilter && <label className="select">
            <select aria-label="Filter by type" value={typeFilter} onChange={event => setTypeFilter(event.target.value)}>
              {['All types', ...types].map(type => <option key={type}>{type}</option>)}
            </select>
            <Icon name="chevron" size={14} />
          </label>}
          {setCategoryFilter && <label className="select">
            <select aria-label="Filter by category" value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)}>
              <option value="All categories">All categories</option>
              {sortedCategories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
            <Icon name="chevron" size={14} />
          </label>}
          <label className="select">
            <select aria-label="Filter by status" value={filter} onChange={event => setFilter(event.target.value)}>
              {['All statuses', ...statuses].map(status => <option key={status}>{status}</option>)}
            </select>
            <Icon name="chevron" size={14} />
          </label>
          <label className="select">
            <select aria-label="Sort titles" value={sort} onChange={event => setSort(event.target.value)}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="name">Title A–Z</option>
            </select>
            <Icon name="chevron" size={14} />
          </label>
          {hasFilters && <button type="button" className="button secondary catalog-reset" onClick={() => resetFilters()}>Reset filters</button>}
        </div>}
      <ContentTable
        titles={recent ? titles.slice(0, 4) : sortedTitles}
        categories={categories}
        onEdit={onEdit}
        onPreview={openPreview}
        onView={recent ? undefined : title => setTitleAction({ kind: 'view', title })}
        onDelete={recent || !onDelete ? undefined : title => setTitleAction({ kind: 'delete', title })}
        compact={!recent} emptyMessage={recent || hasFilters ? undefined : 'No titles in your catalog yet.'}
      />
    </section>

    {titleAction && <TitleActionDialog {...titleAction} categories={categories} onEdit={onEdit} onDelete={onDelete}
      onClose={() => setTitleAction(null)} />}

    {previewTitle && <div className="modal-backdrop" role="presentation" onClick={event => { if (event.target === event.currentTarget) setPreviewTitle(null); }}>
      <div className="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="quick-preview-heading">
        <div className="modal-header">
          <div>
            <h2 id="quick-preview-heading">{previewTitle.name}</h2>
            <p>{[previewTitle.type, previewTitle.genre, previewTitle.language, previewTitle.rating].filter(Boolean).join(' · ')}</p>
          </div>
          <button type="button" className="icon-button" aria-label="Close preview" onClick={() => setPreviewTitle(null)}><Icon name="close" /></button>
        </div>
        {sources.length > 1 && <div className="preview-tabs" role="group" aria-label="Video sources">
          {sources.map(([id, label]) => <button key={id} type="button" aria-pressed={activeSource?.[0] === id} onClick={() => setPreviewSource(id)}>{label}</button>)}
        </div>}
        <MediaPreview asset={activeSource?.[2]} tracks={previewTitle.subtitles || []} title={`${previewTitle.name} preview`} />
        {previewTitle.synopsis && <p className="preview-synopsis">{previewTitle.synopsis}</p>}
        <div className="modal-meta">
          <StatusBadge status={previewTitle.status} />
          {previewTitle.access && <span className="demo-tag">{previewTitle.access}</span>}
        </div>
        <div className="modal-footer">
          <button type="button" className="button secondary" onClick={() => setPreviewTitle(null)}>Close</button>
          <button type="button" className="button primary" onClick={() => { const target = previewTitle; setPreviewTitle(null); onEdit(target, 'Video & audio'); }}>Open in studio</button>
        </div>
      </div>
    </div>}
  </>;
}
