import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from 'shared/ui/Icon';
import { AssetImage } from 'features/catalog/components/AssetPreview';
import { SearchField, StateBadge, matches } from '../components/AdminUi';
import { moveItem } from '../categoryLayout';
import { MoveControls } from './CategoryContent';

function DrawerPoster({ title }) {
  return <span className="category-drawer-poster" aria-hidden="true">
    <Icon name="film" size={13} />
    {title.assets?.poster && <AssetImage asset={title.assets.poster} alt="" />}
  </span>;
}

export default function CategoryTitleDrawer({ category, titles, selected, onChange, onSave, onClose, returnFocus }) {
  const [mode, setMode] = useState(selected.length ? 'priority' : 'library');
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [issue, setIssue] = useState('');
  const dialog = useRef(null);
  const heading = useRef(null);
  const scroll = useRef(null);
  const saveLock = useRef(false);
  const selectedIds = selected.map(title => title.id);
  const selectedSet = new Set(selectedIds);
  const initialIds = useRef(selectedIds);
  const changed = selectedIds.length !== initialIds.current.length ||
    selectedIds.some((id, index) => id !== initialIds.current[index]);
  const publishedCount = selected.filter(title => title.status === 'Published').length;
  const results = query.trim() ? titles.filter(title => matches(query, [title.name, title.type, title.genre, title.status])) : titles;
  const addable = results.filter(title => !selectedSet.has(title.id));

  useEffect(() => {
    const trigger = returnFocus || document.activeElement;
    const element = dialog.current;
    if (typeof element.showModal === 'function') element.showModal();
    else element.setAttribute('open', '');
    heading.current?.focus({ preventScroll: true });
    return () => {
      if (element.open && typeof element.close === 'function') element.close();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [returnFocus]);

  function switchMode(next) {
    setMode(next);
    if (scroll.current) scroll.current.scrollTop = 0;
  }

  async function save(event) {
    event.preventDefault();
    if (saveLock.current || !changed) return;
    saveLock.current = true;
    setSaving(true);
    setIssue('');
    try {
      if (!(await onSave())) setIssue('Could not save the title order. Your changes are still here. Try again.');
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  }

  return createPortal(<dialog className="category-title-drawer" ref={dialog} aria-labelledby="arrange-category-title"
    onCancel={event => { event.preventDefault(); if (!saveLock.current) onClose(); }}>
    <form className="category-drawer-form" onSubmit={save} aria-busy={saving}>
      <header className="category-drawer-heading">
        <div><p>{category.name}</p><h2 ref={heading} id="arrange-category-title" tabIndex={-1}>Arrange titles</h2></div>
        <button className="icon-button" type="button" disabled={saving} aria-label="Close title organizer" onClick={onClose}><Icon name="close" /></button>
      </header>
      <fieldset className="category-drawer-controls" disabled={saving}>
        <div className="category-drawer-tabs" role="group" aria-label="Title organizer views">
          <button type="button" className="choice-button" aria-pressed={mode === 'priority'} onClick={() => switchMode('priority')}>
            Priority <span>{selected.length}</span>
          </button>
          <button type="button" className="choice-button" aria-pressed={mode === 'library'} onClick={() => switchMode('library')}>
            <Icon name="plus" size={16} /> Add titles
          </button>
        </div>
        <section className="category-drawer-list" ref={scroll} aria-label={mode === 'priority' ? 'Title priority' : 'Content Library titles'}>
          {mode === 'priority' ? <>
            {selected.length ? <>
              <p className="category-drawer-hint">Use ↑ ↓ to set priority. Drafts stay out of the app.</p>
              <ol className="category-drawer-items">
                {selected.map((title, index) => <li key={title.id}>
                  <span className="category-drawer-rank" aria-hidden="true">{index + 1}</span>
                  <DrawerPoster title={title} />
                  <div className="category-drawer-title"><strong><span className="sr-only">{index + 1}. </span>{title.name}</strong><StateBadge state={title.status} /></div>
                  <div className="category-content-actions">
                    <MoveControls name={title.name} index={index} length={selected.length}
                      onMove={step => onChange(moveItem(selectedIds, index, step))} />
                    <button type="button" className="icon-button" aria-label={'Remove ' + title.name + ' from category'} title="Remove from category"
                      onClick={() => onChange(selectedIds.filter(id => id !== title.id))}><Icon name="close" size={16} /></button>
                  </div>
                </li>)}
              </ol>
            </> : <div className="category-drawer-empty"><strong>No titles yet</strong><p>Choose titles from the Content Library.</p>
              <button type="button" className="button secondary" onClick={() => switchMode('library')}>Browse titles</button></div>}
          </> : <>
            <div className="category-drawer-search" onKeyDown={event => {
              if (event.key === 'Enter' && event.target.type === 'search') event.preventDefault();
            }}>
              <SearchField label="Search available titles" placeholder="Search by title, type or genre" value={query} onChange={setQuery} />
              <div className="category-drawer-search-meta">
                <span>{selected.length} selected · {results.length} results</span>
                {query.trim() && addable.length > 1 && <button type="button" className="button secondary action-compact"
                  onClick={() => onChange([...selectedIds, ...addable.map(title => title.id)])}>Add all {addable.length} matches</button>}
              </div>
            </div>
            <ul className="category-drawer-items category-drawer-library">
              {results.map(title => <li key={title.id}><label>
                <input type="checkbox" checked={selectedSet.has(title.id)} onChange={event =>
                  onChange(event.target.checked ? [...selectedIds, title.id] : selectedIds.filter(id => id !== title.id))} />
                <DrawerPoster title={title} />
                <span><strong>{title.name}</strong><small>{title.type} · {title.status}</small></span>
              </label></li>)}
            </ul>
            {!results.length && <p className="category-drawer-empty">No matching titles.</p>}
          </>}
        </section>
      </fieldset>
      <footer className="category-drawer-footer">
        {issue && <p className="editor-feedback" role="alert">{issue}</p>}
        <span aria-live="polite">{publishedCount} published{changed ? ' · Unsaved' : ''}</span>
        <div>
          <button className="button secondary" type="button" disabled={saving} onClick={onClose}>Cancel</button>
          <button className="button primary" type="submit" disabled={saving || !changed}>{saving ? 'Saving…' : 'Save title order'}</button>
        </div>
      </footer>
    </form>
  </dialog>, document.body);
}
