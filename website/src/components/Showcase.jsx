import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { featured, rows, samples } from '../lib/titles.js';
import Billboard from './Billboard.jsx';
import { DriftRow, ScrollRow } from './CardRow.jsx';
import Facts from './Facts.jsx';
import Icon from './Icon.jsx';

/** Banners and card rows from content/titles.json, with one details window for all of them. */
export default function Showcase() {
  const [title, setTitle] = useState(null);
  const dialog = useRef(null);
  useEffect(() => { if (title) dialog.current.showModal(); }, [title]);
  const close = () => dialog.current.close();
  return <>
    <Billboard items={featured} onOpen={setTitle} />
    <div className="rows">
      {rows.map(row => {
        const Row = row.scroll ? DriftRow : ScrollRow;
        return <Row key={row.title} {...row} onOpen={setTitle} />;
      })}
      {samples && <p className="note band">The titles and pictures shown here are samples.</p>}
    </div>
    <dialog ref={dialog} className="title-window" aria-labelledby="title-window-name" onClose={() => setTitle(null)}
      onClick={event => { if (event.target === dialog.current) close(); }}>
      {title && <div>
        <img src={title.thumb} alt="" width="640" height="360" />
        <button type="button" className="close" aria-label="Close" onClick={close}><Icon name="close" /></button>
        <div className="title-text">
          <h2 id="title-window-name">{title.name}</h2>
          <Facts title={title} />
          <p>{title.text}</p>
          <Link className="button" to="/#plans" onClick={close}>See plans</Link>
        </div>
      </div>}
    </dialog>
  </>;
}
