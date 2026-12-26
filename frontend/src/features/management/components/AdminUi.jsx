import Select from 'shared/ui/Select';
import { SummaryCard, SummaryGrid } from 'shared/ui/SummaryCard';
import { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from 'shared/ui/Icon';
import { StatusBadge as SharedStatusBadge } from 'shared/ui/Badge';

export const counts = (items, value) => items.filter(item => item.state === value).length;

export function StateBadge({ state }) {
  return <SharedStatusBadge status={state} />;
}

export function PanelHead({ title, description, titleRef, children }) {
  return <div className="section-header op-panel-head">
    <div><h2 ref={titleRef} tabIndex={titleRef ? -1 : undefined}>{title}</h2>{description && <p>{description}</p>}</div>{children}
  </div>;
}

export function Header({ title, description, action, onAction }) {
  return <div className="page-heading op-heading">
    <div><h1>{title}</h1><p>{description}</p></div>
    {action && <button type="button" className="button primary" onClick={onAction}><Icon name="plus" size={16} />{action}</button>}
  </div>;
}

/** The last failed save (`error`), `clear`, and `enter`, which dialogs call so that they show it instead of the page. */
export const RecordSaveError = createContext(null);

export function RecordForm({ title, values, fields, onChange, onSubmit, onClose, error, submitText = 'Save changes', submitTone = 'primary', variant = 'modal', dialogClassName, scrollLabel, description, readOnly = false, children }) {
  const formTitle = useRef(null);
  const dialogRef = useRef(null);
  const titleId = useId();
  const descriptionId = useId();
  const [saving, setSaving] = useState(false);
  const savingLock = useRef(false);
  const remote = useContext(RecordSaveError);
  const context = useRef(remote);
  useEffect(() => { context.current = remote; });
  const clearRemote = () => context.current?.clear();
  const popup = Boolean(onClose);
  useEffect(() => popup ? context.current?.enter?.() : undefined, [popup]);
  useEffect(() => {
    const trigger = document.activeElement;
    const dialog = dialogRef.current;
    if (dialog) {
      context.current?.clear();
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }
    formTitle.current?.focus({ preventScroll: popup });
    return () => {
      if (dialog?.open && typeof dialog.close === 'function') dialog.close();
      if (dialog && trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [popup]);

  function close() {
    if (savingLock.current) return;
    clearRemote();
    onClose?.();
  }
  async function submit(event) {
    event.preventDefault();
    if (readOnly || savingLock.current) return;
    savingLock.current = true;
    clearRemote();
    setSaving(true);
    try {
      await onSubmit(values);
    } finally {
      savingLock.current = false;
      setSaving(false);
    }
  }
  const formError = error || (popup ? remote?.error : '');
  const formFields = <fieldset className="op-field-grid" disabled={saving}>
    {formError && <p className="editor-feedback op-wide" role="alert">{formError}</p>}
    {fields.map(([key, label, type, required, extra]) => <Field key={key} label={label} type={type} required={required} value={values[key]} onChange={value => onChange(key, value)} {...extra} />)}
    {children}
  </fieldset>;
  const content = <section className="panel op-form">
    <div className="section-header op-panel-head">
      <div><h2 ref={formTitle} id={titleId} tabIndex={-1}>{title}</h2>
        {description && <p id={descriptionId}>{description}</p>}</div>
      {popup && <button type="button" className="icon-button" aria-label="Close form" disabled={saving} onClick={close}><Icon name="close" /></button>}
    </div>
    <form onSubmit={submit} aria-busy={saving}>
      <div className="record-form-scroll" {...(scrollLabel && { role: 'region', 'aria-label': scrollLabel, tabIndex: 0 })}>{formFields}</div>
      <div className="op-form-actions">
        {onClose && <button type="button" className="button secondary" disabled={saving} onClick={close}>{readOnly ? 'Close' : 'Cancel'}</button>}
        {!readOnly && <button type="submit" className={'button ' + submitTone} disabled={saving}>{saving ? 'Saving…' : submitText}</button>}
      </div>
    </form>
  </section>;
  return popup ? createPortal(<dialog className={['record-dialog', variant === 'drawer' && 'record-drawer', dialogClassName].filter(Boolean).join(' ')}
    aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined} ref={dialogRef}
    onCancel={event => { event.preventDefault(); close(); }}>{content}</dialog>, document.body) : content;
}

export function Field({ label, type = 'text', value, required, onChange, help, ...inputProps }) {
  if (type === 'checkbox') return <label className="op-switch-row">
    <span>{label}{help && <small>{help}</small>}</span>
    <input type="checkbox" checked={Boolean(value)} onChange={event => onChange(event.target.checked)} />
  </label>;
  const props = { value: value ?? '', required, onChange: event => onChange(event.target.value), ...inputProps };
  return <label className={`upload-control${type === 'textarea' ? ' op-wide' : ''}`}>
    <span>{label}</span>
    {Array.isArray(type) ? <Select {...props}>{type.map(option => {
      const [id, name] = Array.isArray(option) ? option : [option, option];
      return <option key={id} value={id}>{name}</option>;
    })}</Select> : type === 'textarea' ? <textarea rows={5} maxLength={12000} {...props} />
      : <input type={type} {...(type === 'text' && { maxLength: 160 })} {...props} />}
    {help && <small>{help}</small>}
  </label>;
}

export function Segments({ label, options, value, onChange }) {
  return <div className="op-segments" role="group" aria-label={label}>
    {options.map(option => <button key={option} type="button" className="choice-button" aria-pressed={option === value} onClick={() => onChange(option)}>{option}</button>)}
  </div>;
}

/** A table of records. On phones each row becomes a card, unless `className` brings its own small layout. */
export function RecordTable({ title, titleRef, className, columns, rows, onEdit, renderActions, editLabel = 'Edit', filters,
  description, empty = 'No records match the current filters.' }) {
  const hasActions = onEdit || renderActions;
  return <section className={'panel op-table ' + (className || 'op-table-stacked')}>
    <PanelHead title={title} titleRef={titleRef} description={description ?? (rows.length + (rows.length === 1 ? ' record' : ' records'))}>{filters}</PanelHead>
    {rows.length ? <div className="table-scroll"><table aria-label={title}>
      <thead><tr>{columns.map(([column, , cellClass]) => <th scope="col" key={column} className={cellClass}>{column}</th>)}{hasActions && <th scope="col" className="record-actions-cell">Actions</th>}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}>{columns.map(([column, render, cellClass]) => <td key={column} className={cellClass} data-label={column}>{render(row)}</td>)}
        {hasActions && <td className="record-actions-cell">{renderActions ? renderActions(row) : <button className="button secondary action-compact" type="button" aria-label={editLabel + ' ' + (row.name || row.id)} onClick={() => onEdit(row)}>{editLabel}</button>}</td>}</tr>)}</tbody>
    </table></div> : <div className="empty">{empty}</div>}
  </section>;
}

export function useDraft() {
  const [draft, setDraft] = useState(null);
  return { draft, open: setDraft, close: () => setDraft(null), change: (key, value) => setDraft(old => ({ ...old, [key]: value })) };
}

export function displayName(user, { showEmail = true } = {}) {
  return user ? <div className="op-person"><span className="op-avatar" aria-hidden="true">{user.name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()}
    {user.avatarUrl && <img src={user.avatarUrl} alt="" loading="lazy" onError={event => { event.currentTarget.hidden = true; }} />}</span>
    <div><strong>{user.name}</strong>{showEmail && <small>{user.email}</small>}</div></div> : 'Unknown user';
}

export const stateColumn = ['Status', row => <StateBadge state={row.state} />];
export const nameColumn = ['Name', row => <strong>{row.name}</strong>];
export const matches = (word, values) => values.filter(Boolean).some(value => String(value).toLowerCase().includes(word.trim().toLowerCase()));

export function SearchField({ label = 'Search records', value, onChange, placeholder = 'Search…' }) {
  return <label className="search op-search">
    <Icon name="search" />
    <input aria-label={label} type="search" placeholder={placeholder} value={value} onChange={event => onChange(event.target.value)} />
    {value && <button type="button" className="search-clear" aria-label={`Clear ${label.toLowerCase()}`} onClick={() => onChange('')}><Icon name="close" size={14} /></button>}
  </label>;
}

export function Filters({ query, onSearch, filter, onFilter, states, searchLabel, placeholder, statusLabel = 'Filter status', allLabel = 'All' }) {
  return <div className="op-filters">
    <SearchField label={searchLabel} placeholder={placeholder} value={query} onChange={onSearch} />
    <Select className="op-select" aria-label={statusLabel} value={filter} onChange={event => onFilter(event.target.value)}>
        <option value="All">{allLabel}</option>{states.map(state => <option key={state}>{state}</option>)}
      </Select>
  </div>;
}

export function StatBar({ items }) {
  return <SummaryGrid columns={3} label="Summary totals">
    {items.map(([label, value, icon]) => <SummaryCard key={label} label={label} value={value} icon={icon} />)}
  </SummaryGrid>;
}
