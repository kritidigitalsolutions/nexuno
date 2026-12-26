import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Badge } from './Badge';
import Icon from './Icon';
import './DetailsDrawer.css';

/**
 * The View panel at the right edge: a heading, an optional identity row and section tabs, the details,
 * and Close beside `actions`. `tabs` are [key, label, icon, short label].
 */
export default function DetailsDrawer({ title, description, identity, tabs, tab, onTab, onClose, actions, children }) {
  const dialog = useRef(null);
  const heading = useRef(null);
  const body = useRef(null);
  const headingId = useId();

  useEffect(() => {
    const trigger = document.activeElement;
    const element = dialog.current;
    if (typeof element.showModal === 'function') element.showModal();
    else element.setAttribute('open', '');
    heading.current?.focus({ preventScroll: true });
    return () => {
      if (element.open && typeof element.close === 'function') element.close();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  function choose(key) {
    onTab(key);
    if (body.current) body.current.scrollTop = 0;
  }

  return createPortal(<dialog className="details-drawer" ref={dialog} aria-labelledby={headingId}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className={identity || tabs ? 'drawer-layout' : 'drawer-layout drawer-layout-plain'}>
      <header className="drawer-header">
        <div><h2 id={headingId} ref={heading} tabIndex={-1}>{title}</h2>{description && <p>{description}</p>}</div>
        <button type="button" className="icon-button" aria-label="Close details" onClick={onClose}><Icon name="close" /></button>
      </header>
      {(identity || tabs) && <div className="drawer-nav">
        {identity && <div className="drawer-identity">{identity}</div>}
        {tabs && <div className="drawer-tabs" role="group" aria-label="Detail sections" style={{ '--drawer-tabs': tabs.length }}>
          {tabs.map(([key, label, icon, short = label]) => <button className="choice-button" type="button" key={key}
            aria-label={label} title={label} aria-pressed={tab === key} onClick={() => choose(key)}>
            <Icon name={icon} size={18} /><span>{short}</span>
          </button>)}
        </div>}
      </div>}
      <div ref={body} className="drawer-body">{children}</div>
      <footer className="drawer-footer">
        <button type="button" className="button secondary" onClick={onClose}>Close</button>
        {actions}
      </footer>
    </div>
  </dialog>, document.body);
}

/** Loading and failure states of a record read with useRecord. */
export function DetailsState({ label, error, onRetry }) {
  return error
    ? <div className="drawer-empty" role="alert">{error} <button className="text-button" type="button" onClick={onRetry}>Try again</button></div>
    : <p className="drawer-empty" role="status">Loading {label}…</p>;
}

/** Labelled values. An empty value reads "Not set"; `undefined` leaves the field out. */
export function Details({ title, fields }) {
  const shown = fields.filter(([, value]) => value !== undefined);
  return <section aria-label={title}>
    <h3>{title}</h3>
    <dl className="drawer-fields">{shown.map(([label, value]) =>
      <div key={label}><dt>{label}</dt><dd>{value === '' || value === null ? 'Not set' : value}</dd></div>)}</dl>
  </section>;
}

export function DetailsText({ title, text, empty = 'Not set' }) {
  return <section aria-label={title}>
    <h3>{title}</h3>
    {text ? <p className="drawer-text">{text}</p> : <p className="drawer-empty">{empty}</p>}
  </section>;
}

/** An image that falls back to an icon while it is missing. `shape` is wide, poster, square, round, thumb, or avatar and banner for table rows. */
export function DetailsImage({ url, alt = '', icon = 'image', shape = 'wide' }) {
  const [failed, setFailed] = useState('');
  return <span className={'drawer-image drawer-image-' + shape}>
    {url && failed !== url ? <img src={url} alt={alt} loading="lazy" onError={() => setFailed(url)} />
      : <span role={alt ? 'img' : undefined} aria-label={alt ? alt + ' (not available)' : undefined}><Icon name={icon} size={['thumb', 'avatar', 'banner'].includes(shape) ? 16 : 24} /></span>}
  </span>;
}

/** A list of small records: `{ id, name, lines, badge, image }`. `image: ''` shows the icon in the image's place. */
export function RecordList({ title, icon, records, empty, count = records.length }) {
  return <section aria-label={title}>
    <div className="drawer-section-heading"><h3>{title}</h3>{count > 0 && <Badge>{count}</Badge>}</div>
    {records.length ? <ul className="drawer-records">{records.map(({ id, name, lines = [], badge, image }) => <li key={id}>
      {image === undefined ? <span className="drawer-record-icon" aria-hidden="true"><Icon name={icon} size={16} /></span>
        : <DetailsImage url={image} icon={icon} shape="thumb" />}
      <div className="drawer-record-text"><strong>{name}</strong>{lines.filter(Boolean).map(line => <small key={line}>{line}</small>)}</div>
      {badge}
    </li>)}</ul> : <p className="drawer-empty">{empty}</p>}
  </section>;
}
