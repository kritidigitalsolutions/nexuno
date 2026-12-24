import { useLayoutEffect } from 'react';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * Parallax and reveal-on-scroll for a page.
 * - [data-scene="top"] gets --p from 0 (page top) to 1 (scrolled past).
 * - [data-scene] gets --p from -1 (below the screen) through 0 (centred) to 1 (above it).
 * - The top scene also gets --mx and --my (-1 to 1) from the mouse.
 * - [data-reveal] elements below the screen are hidden until they scroll into view.
 * The CSS decides how far each layer moves. Without JavaScript, or with "reduce motion" on, nothing is
 * hidden and nothing moves.
 */
export default function useScrollEffects(ref) {
  useLayoutEffect(() => {
    const root = ref.current;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const scenes = [...root.querySelectorAll('[data-scene]')];
    const hero = scenes.find(scene => scene.dataset.scene === 'top');
    const mouse = { x: 0, y: 0, targetX: 0, targetY: 0 };
    let frame = 0;

    function draw() {
      frame = 0;
      const screen = window.innerHeight;
      // Read every position before writing any style, so the browser lays the page out only once.
      const boxes = scenes.map(scene => scene.getBoundingClientRect());
      scenes.forEach((scene, index) => {
        const { top, height } = boxes[index];
        if (top > screen + 200 || top + height < -200) return;
        const progress = scene === hero
          ? clamp(window.scrollY / height, 0, 1)
          : clamp((screen / 2 - (top + height / 2)) / ((screen + height) / 2), -1, 1);
        scene.style.setProperty('--p', progress.toFixed(4));
      });
      if (!hero) return;
      mouse.x += (mouse.targetX - mouse.x) * 0.12;
      mouse.y += (mouse.targetY - mouse.y) * 0.12;
      hero.style.setProperty('--mx', mouse.x.toFixed(3));
      hero.style.setProperty('--my', mouse.y.toFixed(3));
      if (Math.abs(mouse.targetX - mouse.x) + Math.abs(mouse.targetY - mouse.y) > 0.01) schedule();
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(draw); }
    function followMouse(event) {
      if (event.pointerType !== 'mouse') return;
      const box = hero.getBoundingClientRect();
      mouse.targetX = clamp(((event.clientX - box.left) / box.width) * 2 - 1, -1, 1);
      mouse.targetY = clamp(((event.clientY - box.top) / box.height) * 2 - 1, -1, 1);
      schedule();
    }
    function releaseMouse() { mouse.targetX = 0; mouse.targetY = 0; schedule(); }

    const hidden = [...root.querySelectorAll('[data-reveal]')]
      .filter(element => element.getBoundingClientRect().top > window.innerHeight * 0.92);
    hidden.forEach(element => { element.dataset.reveal = 'wait'; });
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      // Also show what a link or the End key jumped past.
      if (!entry.isIntersecting && entry.boundingClientRect.top > 0) return;
      entry.target.dataset.reveal = 'show';
      observer.unobserve(entry.target);
    }), { rootMargin: '0px 0px -8% 0px' });
    hidden.forEach(element => observer.observe(element));

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    hero?.addEventListener('pointermove', followMouse);
    hero?.addEventListener('pointerleave', releaseMouse);
    draw();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      hidden.forEach(element => { element.dataset.reveal = ''; });
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      hero?.removeEventListener('pointermove', followMouse);
      hero?.removeEventListener('pointerleave', releaseMouse);
    };
  }, [ref]);
}
