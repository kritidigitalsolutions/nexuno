import { useCallback, useEffect, useRef, useState } from 'react';

const SPEED = 38; // pixels per second
const wrap = (value, size) => ((value % size) + size) % size;

/**
 * Moves a row of cards sideways in an endless loop. `track` holds `copies` identical lists, and the position
 * wraps after the width of one list, so the jump cannot be seen. Scrolling the page speeds the row up for a
 * moment. The row stops under the mouse, under keyboard focus, while dragged and while off screen.
 * Without JavaScript or with "reduce motion" on, there is one list and the row is an ordinary scroller.
 */
export default function useDrift({ paused, toLeft }) {
  const view = useRef(null);
  const track = useRef(null);
  const state = useRef({ x: 0, speed: 0, go: 0, boost: 0, hover: false, focus: false, drag: null, paused: false });
  const [copies, setCopies] = useState(1);
  const looping = copies > 1;
  useEffect(() => { state.current.paused = paused; }, [paused]);

  // One list more than fills the row, so the loop never shows a gap.
  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    function measure() {
      const width = track.current.firstElementChild.getBoundingClientRect().width;
      setCopies(still.matches || !width ? 1 : Math.ceil(view.current.clientWidth / width) + 1);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(view.current);
    still.addEventListener('change', measure);
    return () => { observer.disconnect(); still.removeEventListener('change', measure); };
  }, []);

  useEffect(() => {
    if (!looping) return undefined;
    const box = view.current;
    const strip = track.current;
    const list = strip.firstElementChild;
    const row = state.current;
    let frame = 0;
    let last = 0;
    let page = window.scrollY;
    let size = 0;
    const sizes = new ResizeObserver(() => { size = list.getBoundingClientRect().width; });
    size = list.getBoundingClientRect().width;
    sizes.observe(list);
    box.scrollLeft = 0;

    function draw(now) {
      const seconds = Math.min(now - (last || now), 50) / 1000;
      last = now;
      const held = row.paused || row.hover || row.focus || row.drag;
      row.speed += ((held ? 0 : SPEED + row.boost) - row.speed) * Math.min(1, seconds * 6);
      row.boost *= Math.exp(-seconds * 4);
      const glide = row.go * Math.min(1, seconds * 7);
      row.go -= glide;
      row.x = wrap(row.x + glide + (toLeft ? 1 : -1) * row.speed * seconds, size);
      strip.style.transform = `translate3d(${-row.x}px, 0, 0)`;
      frame = requestAnimationFrame(draw);
    }
    const watcher = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      last = 0;
      if (entry.isIntersecting) frame = requestAnimationFrame(draw);
    });
    watcher.observe(box);

    function down(event) {
      row.dragged = false;
      if (event.button === 0) row.press = { id: event.pointerId, from: event.clientX, x: event.clientX, time: event.timeStamp, pace: 0 };
    }
    function move(event) {
      const press = row.press;
      if (!press || press.id !== event.pointerId) return;
      if (!row.drag) {
        if (Math.abs(event.clientX - press.from) < 6) return;
        row.drag = press;
        row.dragged = true;
        row.go = 0;
        box.setPointerCapture(event.pointerId);
      }
      const by = press.x - event.clientX;
      const time = Math.max(1, event.timeStamp - press.time);
      press.pace = press.pace * 0.6 + (by / time) * 0.4;
      press.x = event.clientX;
      press.time = event.timeStamp;
      row.x = wrap(row.x + by, size);
    }
    function up(event) {
      if (row.drag && event.timeStamp - row.drag.time < 80) row.go = Math.max(-900, Math.min(900, row.drag.pace * 260));
      row.press = null;
      row.drag = null;
    }
    // A drag that ends on a card must not open it.
    function click(event) { if (row.dragged) { event.stopPropagation(); event.preventDefault(); row.dragged = false; } }
    function wheel(event) {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      event.preventDefault();
      row.x = wrap(row.x + event.deltaX, size);
    }
    function enter(event) { if (event.pointerType === 'mouse') row.hover = true; }
    function leave() { row.hover = false; }
    function focus(event) {
      if (!event.target.matches(':focus-visible')) return;
      row.focus = true;
      const card = event.target.closest('li');
      if (!list.contains(card)) return;
      row.x = wrap(row.x, size);
      row.go = Math.max(0, card.offsetLeft - Math.max(24, (box.clientWidth - card.offsetWidth) / 2)) - row.x;
    }
    function blur() { row.focus = false; }
    function scroll() {
      row.boost = Math.min(320, row.boost + Math.abs(window.scrollY - page) * 1.2);
      page = window.scrollY;
    }
    const events = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up, pointerenter: enter, pointerleave: leave, focusin: focus, focusout: blur };
    Object.entries(events).forEach(([name, handler]) => box.addEventListener(name, handler));
    box.addEventListener('click', click, true);
    box.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('scroll', scroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      watcher.disconnect();
      Object.entries(events).forEach(([name, handler]) => box.removeEventListener(name, handler));
      box.removeEventListener('click', click, true);
      box.removeEventListener('wheel', wheel);
      window.removeEventListener('scroll', scroll);
      strip.style.transform = '';
    };
  }, [looping, toLeft]);

  /** Moves most of a screen: 1 shows the next cards, -1 the previous ones. */
  const step = useCallback(way => {
    const distance = way * view.current.clientWidth * 0.6;
    if (track.current.childElementCount > 1) state.current.go += distance;
    else view.current.scrollBy({ left: distance });
  }, []);
  return { view, track, copies, step };
}
