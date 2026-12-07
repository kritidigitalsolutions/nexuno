import { useEffect, useRef, useState } from 'react';
import Icon from 'shared/ui/Icon';
import { StatusBadge as SharedStatusBadge } from 'shared/ui/Badge';

export const counts = (items, value) => items.filter(item => item.state === value).length;

export function StateBadge({ state }) {
  return <SharedStatusBadge status={state} />;
}

export function PanelHead({ title, description, children }) {
  return <div className="section-header op-panel-head">
    <div><h2>{title}</h2>{description && <p>{description}</p>}</div>{children}
  </div>;
}

export function Header({ title, description, action, onAction }) {
  return <div className="page-heading op-heading">
    <div><h1>{title}</h1><p>{description}</p></div>
    {action && <button type="button" className="button primary" onClick={onAction}><Icon name="plus" size={16} />{action}</button>}
  </div>;
}

export function RecordForm({ title, values, fields, onChange, onSubmit, onClose, submitText = 'Save changes', children }) {
  const formTitle = useRef(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { formTitle.current?.focus(); }, []);
  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await onSubmit(values);
    } finally {
      setSaving(false);
    }
  }
  return <section className="panel op-form">
    <div className="section-header op-panel-head"><h2 ref={formTitle} tabIndex={-1}>{title}</h2></div>
    <form onSubmit={submit} aria-busy={saving}>
      <fieldset className="op-field-grid" disabled={saving}>
        {fields.map(([key, label, type, required, extra]) => <Field key={key} label={label} type={type} required={required} value={values[key]} onChange={value => onChange(key, value)} {...extra} />)}
        {children}
      </fieldset>
      <div className="op-form-actions">
        {onClose && <button type="button" className="button secondary" disabled={saving} onClick={onClose}>Cancel</button>}
        <button type="submit" className="button primary" disabled={saving}>{saving ? 'Saving…' : submitText}</button>
      </div>
    </form>
  </section>;
}

export function Field({ label, type = 'text', value, required, onChange, help, ...inputProps }) {
  if (type === 'checkbox') return <label className="op-switch-row">
    <span>{label}{help && <small>{help}</small>}</span>
    <input type="checkbox" checked={Boolean(value)} onChange={event => onChange(event.target.checked)} />
  </label>;
  const props = { value: value ?? '', required, onChange: event => onChange(event.target.value), ...inputProps };
  return <label className={`upload-control${type === 'textarea' ? ' op-wide' : ''}`}>
    <span>{label}</span>
    {Array.isArray(type) ? <select {...props}>{type.map(option => {
      const [id, name] = Array.isArray(option) ? option : [option, option];
      return <option key={id} value={id}>{name}</option>;
    })}</select> : type === 'textarea' ? <textarea rows={5} maxLength={12000} {...props} />
      : <input type={type} {...(type === 'text' && { maxLength: 160 })} {...props} />}
    {help && <small>{help}</small>}
  </label>;
}

export function Segments({ label, options, value, onChange }) {
  return <div className="op-segments" role="group" aria-label={label}>
    {options.map(option => <button key={option} type="button" aria-pressed={option === value} onClick={() => onChange(option)}>{option}</button>)}
  </div>;
}

export function RecordTable({ title, columns, rows, onEdit, editLabel = 'Edit', filters, empty = 'No records match the current filters.' }) {
  return <section className="panel op-table">
    <PanelHead title={title} description={`${rows.length} ${rows.length === 1 ? 'record' : 'records'}`}>{filters}</PanelHead>
    {rows.length ? <div className="table-scroll"><table aria-label={title}>
      <thead><tr>{columns.map(([column]) => <th scope="col" key={column}>{column}</th>)}{onEdit && <th scope="col">Actions</th>}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}>{columns.map(([column, render]) => <td key={column}>{render(row)}</td>)}
        {onEdit && <td><button className="button secondary op-small" type="button" aria-label={`${editLabel} ${row.name || row.id}`} onClick={() => onEdit(row)}>{editLabel}</button></td>}</tr>)}</tbody>
    </table></div> : <div className="empty">{empty}</div>}
  </section>;
}

export function useDraft() {
  const [draft, setDraft] = useState(null);
  return { draft, open: setDraft, close: () => setDraft(null), change: (key, value) => setDraft(old => ({ ...old, [key]: value })) };
}

export function displayName(user) {
  return user ? <div className="op-person"><span className="op-avatar" aria-hidden="true">{user.name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()}</span>
    <div><strong>{user.name}</strong><small>{user.email}</small></div></div> : 'Unknown user';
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

export function Filters({ query, onSearch, filter, onFilter, states }) {
  return <div className="op-filters">
    <SearchField value={query} onChange={onSearch} />
    <label className="select op-select">
      <select aria-label="Filter status" value={filter} onChange={event => onFilter(event.target.value)}>
        {['All', ...states].map(state => <option key={state}>{state}</option>)}
      </select>
      <Icon name="chevron" size={14} />
    </label>
  </div>;
}

export function StatBar({ items }) {
  return <div className="op-stats">{items.map(([name, value]) => <div className="panel op-stat" key={name}><span>{name}</span><strong>{value}</strong></div>)}</div>;
}
