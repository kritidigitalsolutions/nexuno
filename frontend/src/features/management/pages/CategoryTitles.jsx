import { useState } from 'react';
import { DetailsImage } from 'shared/ui/DetailsDrawer';
import Icon from 'shared/ui/Icon';
import { ActionButton } from 'shared/ui/RowActions';
import { RecordForm, SearchField, StateBadge, matches } from '../components/AdminUi';
import MoveControls from '../components/MoveControls';
import { moveItem, pinnedTitles } from '../categoryLayout';

const Poster = ({ title }) => <DetailsImage url={title.assets?.poster?.url} icon="film" shape="poster" />;

/** Chooses the titles that come first in a category, and their order. `onSave(ids)` stores them. */
export default function CategoryTitles({ category, titles, onSave, onClose }) {
  const [ids, setIds] = useState(() => pinnedTitles(category, titles).map(title => title.id));
  const [view, setView] = useState(ids.length ? 'pinned' : 'library');
  const [query, setQuery] = useState('');
  const pinned = pinnedTitles({ curatedTitleIds: ids }, titles);
  const results = query.trim() ? titles.filter(title => matches(query, [title.name, title.type, title.genre, title.status])) : titles;
  const without = id => ids.filter(other => other !== id);

  return <RecordForm title="Pinned titles" description={category.name} variant="drawer" fields={[]} values={ids} onSubmit={onSave} onClose={onClose} submitText="Save pinned titles">
    <div className="category-titles">
      <p>Pinned titles come first in the app, in this order. The other titles of the category follow by themselves.</p>
      <div className="category-titles-tabs" role="group" aria-label="Pinned title views">
        <button type="button" className="choice-button" aria-pressed={view === 'pinned'} onClick={() => setView('pinned')}>Order ({pinned.length})</button>
        <button type="button" className="choice-button" aria-pressed={view === 'library'} onClick={() => setView('library')}><Icon name="plus" size={16} /> Choose titles</button>
      </div>
      {view === 'pinned' ? pinned.length ? <ol className="category-titles-list" aria-label="Pinned titles in order">
        {pinned.map((title, index) => <li key={title.id}>
          <span className="category-rank" aria-hidden="true">{index + 1}</span>
          <Poster title={title} />
          <div><strong>{title.name}</strong><StateBadge state={title.status} /></div>
          <span className="row-actions row-actions-inline">
            <MoveControls name={title.name} index={index} length={pinned.length} onMove={step => setIds(moveItem(pinned.map(item => item.id), index, step))} />
            <ActionButton label={'Unpin ' + title.name} title="Unpin" icon="close" onClick={() => setIds(without(title.id))} />
          </span>
        </li>)}
      </ol> : <p className="drawer-empty">No pinned titles. The app shows the titles of this category in its own order.</p>
        : <>
          <SearchField label="Search titles" placeholder="Search by title, type or genre" value={query} onChange={setQuery} />
          {results.length ? <ul className="category-titles-list" aria-label="Content Library titles">
            {results.map(title => <li key={title.id}><label>
              <input type="checkbox" checked={ids.includes(title.id)} onChange={event => setIds(event.target.checked ? [...ids, title.id] : without(title.id))} />
              <Poster title={title} />
              <span><strong>{title.name}</strong><small>{title.type} · {title.status}</small></span>
            </label></li>)}
          </ul> : <p className="drawer-empty">{titles.length ? 'No matching titles.' : 'The Content Library has no titles yet.'}</p>}
        </>}
    </div>
  </RecordForm>;
}
