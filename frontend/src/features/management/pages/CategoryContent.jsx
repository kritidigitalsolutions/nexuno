import { useState } from 'react';
import Icon from 'shared/ui/Icon';
import { StateBadge, SearchField, matches } from '../components/AdminUi';
import { moveItem } from '../categoryLayout';

export function MoveControls({ name, index, length, onMove, disabled = false }) {
  return <span className="category-move">
    <button type="button" className="icon-button" aria-label={'Move ' + name + ' up'} title="Move up"
      disabled={disabled || index === 0} onClick={() => onMove(-1)}><Icon name="chevron" size={14} /></button>
    <button type="button" className="icon-button" aria-label={'Move ' + name + ' down'} title="Move down"
      disabled={disabled || index === length - 1} onClick={() => onMove(1)}><Icon name="chevron" size={14} /></button>
  </span>;
}

export default function CategoryContent({ titles, selected, onChange }) {
  const [query, setQuery] = useState('');
  const selectedIds = selected.map(title => title.id);
  const available = titles.filter(title => !selectedIds.includes(title.id));
  const results = query.trim() ? available.filter(title => matches(query, [title.name, title.type, title.genre])) : available;
  return <section className="category-content op-wide" aria-label="Choose and order titles">
    <div className="category-content-pane">
      <h3>Add from Content Library</h3>
      <SearchField label="Search available titles" placeholder="Search titles" value={query} onChange={setQuery} />
      <ul className="category-content-items">
        {results.map(title => <li key={title.id}>
          <span><strong>{title.name}</strong><small>{title.type} · {title.status}</small></span>
          <button type="button" className="button secondary action-compact" aria-label={'Add ' + title.name}
            onClick={() => onChange([...selectedIds, title.id])}><Icon name="plus" size={14} /> Add</button>
        </li>)}
        {!results.length && <li className="category-content-empty">{query.trim() ? 'No matching titles.' : 'No more titles to add.'}</li>}
      </ul>
    </div>
    <div className="category-content-pane">
      <h3>Title priority <span>{selected.length}</span></h3>
      <p>Use the arrows to reorder. The first published title appears first.</p>
      <ol className="category-content-items">
        {selected.map((title, index) => <li key={title.id}>
          <span><strong>{index + 1}. {title.name}</strong><StateBadge state={title.status} /></span>
          <div className="category-content-actions">
            <MoveControls name={title.name} index={index} length={selected.length}
              onMove={step => onChange(moveItem(selectedIds, index, step))} />
            <button type="button" className="icon-button" aria-label={'Remove ' + title.name + ' from category'} title="Remove from category"
              onClick={() => onChange(selectedIds.filter(id => id !== title.id))}><Icon name="close" size={14} /></button>
          </div>
        </li>)}
        {!selected.length && <li className="category-content-empty">Add titles to build this category.</li>}
      </ol>
    </div>
  </section>;
}
