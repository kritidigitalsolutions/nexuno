import { useState } from 'react';
import Icon from './Icon';
import './RowActions.css';

export function ActionButton({ label, icon, title = label, disabled, onClick }) {
  return <button type="button" className="icon-button" aria-label={label} title={title} disabled={disabled} onClick={onClick}>
    <Icon name={icon} size={16} />
  </button>;
}

/** View, edit and delete buttons of a table row; `children` are extra ActionButtons before Delete. */
export default function RowActions({ name, onView, onEdit, onDelete, children }) {
  return <div className="row-actions row-actions-inline" role="group" aria-label={'Actions for ' + name}>
    {onView && <ActionButton label={'View ' + name} title="View details" icon="eye" onClick={onView} />}
    {onEdit && <ActionButton label={'Edit ' + name} title="Edit" icon="edit" onClick={onEdit} />}
    {children}
    {onDelete && <ActionButton label={'Delete ' + name} title="Delete" icon="trash" onClick={onDelete} />}
  </div>;
}

/** Turns a record on or off (show/hide, publish, enable) beside its status badge. `onChange` may be async. */
export function StateSwitch({ on, label, title, disabled = false, onChange, children }) {
  const [busy, setBusy] = useState(false);
  async function toggle() {
    setBusy(true);
    try { await onChange(!on); }
    finally { setBusy(false); }
  }
  return <span className="state-switch">
    <button type="button" role="switch" aria-checked={on} aria-label={label} title={title} aria-busy={busy} disabled={disabled || busy} onClick={toggle}><i aria-hidden="true" /></button>
    {children}
  </span>;
}
