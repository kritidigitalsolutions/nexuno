import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { maxPriority, priorityValue } from '../catalogModel';

/** Sets a title's app priority from the Content Library: 1 is shown first in the app. */
export default function PriorityDialog({ title, titles, onSave, onClose }) {
  const [value, setValue] = useState(title.priority ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef(null);
  const dialog = useRef(null);

  useEffect(() => {
    const trigger = document.activeElement;
    input.current?.focus();
    input.current?.select();
    return () => { if (trigger?.isConnected) trigger.focus(); };
  }, []);

  const priority = priorityValue(value);
  const sharedWith = priority ? titles.filter(other => other.id !== title.id && priorityValue(other.priority) === priority) : [];

  async function save(next) {
    if (busy) return;
    if (next === undefined) {
      setError(`Enter a whole number from 1 to ${maxPriority}, or clear the priority.`);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSave(title, next);
      onClose();
    } catch (issue) {
      setError(issue.message || 'The priority could not be saved.');
      setBusy(false);
    }
  }

  function handleKey(event) {
    if (event.key === 'Escape' && !busy) {
      event.stopPropagation();
      onClose();
    }
    if (event.key !== 'Tab') return;
    const focusable = [...dialog.current.querySelectorAll('input:not([disabled]), button:not([disabled])')];
    const [first, last] = [focusable[0], focusable[focusable.length - 1]];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  return createPortal(<div className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <div ref={dialog} className="modal-dialog catalog-action-dialog" role="dialog" aria-modal="true" aria-labelledby="catalog-priority-title"
      aria-describedby="catalog-priority-copy" aria-busy={busy} onKeyDown={handleKey}>
      <div className="modal-header"><div><h2 id="catalog-priority-title">App priority</h2></div></div>
      <form onSubmit={event => { event.preventDefault(); save(priority); }} noValidate>
        <p className="catalog-delete-copy" id="catalog-priority-copy">
          Choose where <strong>{title.name}</strong> appears in the app. 1 is shown first in Trending, category rows, browse and search; titles without a priority follow.
        </p>
        <label className="upload-control">
          <span>Priority</span>
          <input ref={input} type="number" inputMode="numeric" min={1} max={maxPriority} step={1} placeholder="No priority"
            value={value} disabled={busy} aria-describedby="catalog-priority-shared" onChange={event => { setValue(event.target.value); setError(''); }} />
        </label>
        <p className="catalog-delete-copy" id="catalog-priority-shared" aria-live="polite">
          {sharedWith.length > 0 && `Also priority ${priority}: ${sharedWith.map(other => other.name).join(', ')}. The more viewed title goes first in the app.`}
        </p>
        {error && <p className="editor-feedback" role="alert">{error}</p>}
        <div className="modal-footer">
          <button type="button" className="button secondary" disabled={busy} onClick={onClose}>Cancel</button>
          {title.priority != null && <button type="button" className="button secondary" disabled={busy} onClick={() => save(null)}>Remove priority</button>}
          <button type="submit" className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Save priority'}</button>
        </div>
      </form>
    </div>
  </div>, document.body);
}
