import './Catalog.css';
import Icon from 'shared/ui/Icon';
import { statuses } from './catalogModel';
import ContentTable from './components/ContentTable';

export default function CatalogList({ recent, titles, categories, filter, setFilter, query, setQuery, onBrowse, onEdit }) {
  const visibleTitles = titles.filter(title =>
    (filter === 'All statuses' || title.status === filter) &&
    [title.name, title.genre, title.language, title.type, categories.find(category => category.id === title.categoryId)?.name]
      .some(value => String(value || '').toLowerCase().includes(query.trim().toLowerCase()))
  );
  return <section className="panel catalog">
    <div className="section-header"><div><h2>{recent ? 'Recently updated' : 'All titles'}</h2><p>{recent ? 'The latest changes to your catalog' : `${visibleTitles.length} of ${titles.length} titles`}</p></div>
      {recent ? <button className="button secondary" onClick={onBrowse}>View library</button> : <div className="catalog-tools">
        <label className="search"><Icon name="search" /><input aria-label="Search titles" placeholder="Search titles" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <label className="select"><select aria-label="Filter by status" value={filter} onChange={event => setFilter(event.target.value)}>{['All statuses', ...statuses].map(status => <option key={status}>{status}</option>)}</select><Icon name="chevron" size={14} /></label>
      </div>}
    </div>
    <ContentTable titles={recent ? titles.slice(0, 4) : visibleTitles} onEdit={onEdit} onPreview={title => onEdit(title, 'Video & audio')} />
  </section>;
}
