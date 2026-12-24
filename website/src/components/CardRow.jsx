import { useEffect, useId, useRef, useState } from 'react';
import useDrift from '../lib/useDrift.js';
import Icon from './Icon.jsx';

const sizes = { poster: ['poster', 480, 720], ranked: ['poster', 480, 720], wide: ['thumb', 640, 360] };

function Cards({ items, card, onOpen, copy = false }) {
  const [picture, width, height] = sizes[card];
  // Copies only fill the loop: they can be clicked, but screen readers and the Tab key skip them.
  return <ul className="cards" aria-hidden={copy || undefined}>
    {items.map((title, index) => <li key={title.id}>
      {card === 'ranked' && <span className="rank" aria-hidden="true">{index + 1}</span>}
      <button type="button" className="card" tabIndex={copy ? -1 : undefined} onClick={() => onOpen(title)}
        aria-label={`${card === 'ranked' ? `${index + 1}. ` : ''}${title.name}, ${title.genre} ${title.type.toLowerCase()}`}>
        <img src={title[picture]} alt="" width={width} height={height} loading="lazy" draggable="false" />
        <span className="card-info" aria-hidden="true"><b>{title.genre}</b>{title.language}, {title.rating}</span>
      </button>
    </li>)}
  </ul>;
}

function Row({ title, card, children, controls }) {
  const id = useId();
  return <section className="row" aria-labelledby={id} data-card={card} data-reveal="">
    <div className="row-head band"><h2 id={id}>{title}</h2><div className="controls">{controls}</div></div>
    {children}
  </section>;
}

/** Cards that drift sideways in an endless loop. Visitors can also drag, swipe, scroll or use the arrows. */
export function DriftRow({ title, card, scroll, items, onOpen }) {
  const [paused, setPaused] = useState(false);
  const { view, track, copies, step } = useDrift({ paused, toLeft: scroll === 'left' });
  return <Row title={title} card={card} controls={<>
    <button type="button" aria-label={`${title}: back`} onClick={() => step(-1)}><Icon name="back" /></button>
    <button type="button" className="auto-only" aria-label={`${title}: ${paused ? 'start' : 'stop'} moving`} onClick={() => setPaused(!paused)}><Icon name={paused ? 'play' : 'pause'} /></button>
    <button type="button" aria-label={`${title}: next`} onClick={() => step(1)}><Icon name="next" /></button>
  </>}>
    <div className="lane" ref={view} data-loop={copies > 1 || undefined}>
      <div className="track" ref={track}>
        {Array.from({ length: copies }, (_, index) => <Cards key={index} items={items} card={card} onOpen={onOpen} copy={index > 0} />)}
      </div>
    </div>
  </Row>;
}

/** A row that moves only when the visitor scrolls it. */
export function ScrollRow({ title, card, items, onOpen }) {
  const view = useRef(null);
  const [ends, setEnds] = useState({ start: true, end: false });
  const step = way => view.current.scrollBy({ left: way * view.current.clientWidth * 0.7, behavior: 'smooth' });
  function check() {
    const { scrollLeft, clientWidth, scrollWidth } = view.current;
    const start = scrollLeft < 4;
    const end = scrollLeft + clientWidth > scrollWidth - 4;
    setEnds(old => (old.start === start && old.end === end ? old : { start, end }));
  }
  useEffect(() => {
    const observer = new ResizeObserver(check);
    observer.observe(view.current);
    return () => observer.disconnect();
  }, []);
  return <Row title={title} card={card} controls={!(ends.start && ends.end) && <>
    <button type="button" aria-label={`${title}: back`} aria-disabled={ends.start} onClick={() => step(-1)}><Icon name="back" /></button>
    <button type="button" aria-label={`${title}: next`} aria-disabled={ends.end} onClick={() => step(1)}><Icon name="next" /></button>
  </>}>
    <div className="lane" ref={view} onScroll={check}><Cards items={items} card={card} onOpen={onOpen} /></div>
  </Row>;
}
