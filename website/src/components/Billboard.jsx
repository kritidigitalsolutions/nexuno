import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import Facts from './Facts.jsx';
import Icon from './Icon.jsx';

/**
 * The featured banners. The progress bar under the current thumbnail is the timer: when its CSS animation
 * ends, the next banner shows. The CSS holds the bar still while someone points at or tabs to the text or
 * the controls. With "reduce motion" on there is no bar, so banners change only by hand.
 */
export default function Billboard({ items, onOpen }) {
  const section = useRef(null);
  const swipe = useRef(null);
  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(false);
  const [near, setNear] = useState(false); // true once the banners are close, to load the other pictures
  const [visible, setVisible] = useState(false);
  const go = index => setCurrent((index + items.length) % items.length);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(entry.isIntersecting);
      if (entry.isIntersecting) setNear(true);
    });
    observer.observe(section.current);
    return () => observer.disconnect();
  }, []);

  function endSwipe(event) {
    const start = swipe.current;
    swipe.current = null;
    if (!start) return;
    const x = event.clientX - start.x;
    if (Math.abs(x) > 45 && Math.abs(x) > Math.abs(event.clientY - start.y)) go(current + (x < 0 ? 1 : -1));
  }

  return <section ref={section} className="billboard" aria-roledescription="carousel" aria-label="Featured titles" data-scene=""
    data-paused={paused || !visible || undefined}
    onPointerDown={event => { if (event.pointerType !== 'mouse') swipe.current = { x: event.clientX, y: event.clientY }; }}
    onPointerUp={endSwipe} onPointerCancel={() => { swipe.current = null; }}>
    {items.map((title, index) => <article key={title.id} className="slide" aria-roledescription="slide" aria-label={`${index + 1} of ${items.length}`}
      data-current={index === current || undefined} inert={index !== current}>
      {(index === 0 || near) && <picture>
        <source media="(max-width: 860px)" srcSet={title.tall} width="800" height="1100" />
        <img src={title.banner} alt="" width="1920" height="860" loading={index === 0 ? 'lazy' : undefined} draggable="false" />
      </picture>}
      <div className="slide-copy band">
        <h2><img src={title.logo} alt={title.name} draggable="false" /></h2>
        <Facts title={title} />
        <p>{title.text}</p>
        <div className="actions">
          <Link className="button" to="/#plans">See plans</Link>
          <button className="button quiet" type="button" onClick={() => onOpen(title)}>Details</button>
        </div>
      </div>
    </article>)}
    <div className="reel band">
      <div className="reel-thumbs">
        {items.map((title, index) => <button key={title.id} type="button" aria-label={`Show ${title.name}`} aria-current={index === current || undefined} onClick={() => go(index)}>
          <picture>
            <source media="(max-width: 860px)" srcSet={title.tall} width="800" height="1100" />
            <img src={title.thumb} alt="" width="640" height="360" loading="lazy" draggable="false" />
          </picture>
          {index === current && <i onAnimationEnd={() => go(index + 1)} />}
        </button>)}
      </div>
      <div className="controls">
        <button type="button" aria-label="Previous banner" onClick={() => go(current - 1)}><Icon name="back" /></button>
        <button type="button" className="auto-only" aria-label={paused ? 'Play banners' : 'Pause banners'} onClick={() => setPaused(!paused)}><Icon name={paused ? 'play' : 'pause'} /></button>
        <button type="button" aria-label="Next banner" onClick={() => go(current + 1)}><Icon name="next" /></button>
      </div>
    </div>
  </section>;
}
