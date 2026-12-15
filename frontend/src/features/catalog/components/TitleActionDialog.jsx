import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from 'shared/ui/Icon';
import { StatusBadge } from 'shared/ui/Badge';
import { dateLabel } from 'shared/lib/formatters';

export default function TitleActionDialog({ kind, title, categories, onClose, onEdit, onDelete }) {
  const deleting = kind === 'delete';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const initial = useRef(null);
  const dialog = useRef(null);
  useEffect(() => {
    const trigger = document.activeElement;
    initial.current?.focus();
    return () => {
      if (trigger?.isConnected) trigger.focus();
      else document.querySelector('.catalog-filters input')?.focus();
    };
  }, []);

  async function confirmDelete() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    dialog.current?.focus();
    try {
      await onDelete(title);
      onClose();
    } catch (issue) {
      inFlight.current = false;
      setError(issue.message || 'The title could not be deleted.');
      setBusy(false);
    }
  }

  function handleKey(event) {
    if (event.key === 'Escape' && !inFlight.current) {
      event.stopPropagation();
      onClose();
    }
    if (event.key !== 'Tab') return;
    const buttons = [...dialog.current.querySelectorAll('button:not([disabled])')];
    if (!buttons.length) { event.preventDefault(); return; }
    const [first, last] = [buttons[0], buttons[buttons.length - 1]];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog.current)) {
      event.preventDefault();
      first.focus();
    }
  }

  const fields = [
    ['Type', title.type], ['Genre', title.genre], ['Language', title.language],
    ['Category', categories.find(category => category.id === title.categoryId)?.name],
    ['Access', title.access], ['App priority', title.priority ? '#' + title.priority : 'None'], ['Updated', title.date && dateLabel(title.date)],
  ].filter(([, value]) => value);
  const content = <div className={deleting ? "modal-backdrop" : "modal-backdrop catalog-details-backdrop"} onClick={event => { if (event.target === event.currentTarget && !inFlight.current) onClose(); }}>
    <div ref={dialog} tabIndex={-1} className={deleting ? "modal-dialog catalog-action-dialog" : "modal-dialog catalog-action-dialog catalog-details-drawer"} role={deleting ? 'alertdialog' : 'dialog'}
      aria-modal="true" aria-labelledby="catalog-action-title" aria-describedby={deleting ? 'catalog-delete-copy' : undefined} aria-busy={busy} onKeyDown={handleKey}>
      <div className="modal-header">
        <div><h2 id="catalog-action-title">{deleting ? 'Delete title?' : title.name}</h2>
          {!deleting && <StatusBadge status={title.status} />}
        </div>
        {!deleting && <button ref={initial} type="button" className="icon-button" aria-label="Close title details" onClick={onClose}><Icon name="close" /></button>}
      </div>
      {deleting ? <>
        <p className="catalog-delete-copy" id="catalog-delete-copy"><strong>{title.name}</strong> will be removed from the catalog. This can’t be undone here.</p>
        {error && <p className="editor-feedback" role="alert">{error}</p>}
      </> : <div className="catalog-details-drawer-body">
        {fields.length > 0 && <dl className="catalog-title-details">{fields.map(([label, value]) =>
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
        {title.synopsis && <p className="preview-synopsis">{title.synopsis}</p>}
      </div>}
      <div className="modal-footer">
        {deleting ? <>
          <button ref={initial} type="button" className="button secondary" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="button" className="button action-danger" disabled={busy} onClick={confirmDelete}>{busy ? 'Deleting…' : 'Delete title'}</button>
        </> : <>
          <button type="button" className="button secondary" onClick={onClose}>Close</button>
          <button type="button" className="button primary" onClick={() => { onClose(); onEdit(title); }}>Edit title</button>
        </>}
      </div>
    </div>
  </div>;
  return deleting ? content : createPortal(content, document.body);
}
