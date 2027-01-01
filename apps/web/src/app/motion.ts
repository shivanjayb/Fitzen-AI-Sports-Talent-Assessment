/**
 * Movement shared by every page: view transitions for pages, filters and the theme, and the pointer tilt on cards.
 * The styles are in x/premium.css ("motion"). Without View Transitions, or under Reduce Motion, updates are instant.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

export type Move = 'forward' | 'back' | 'open' | 'swap' | 'theme';
const root = document.documentElement;
export const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let running: { t: ReturnType<Document['startViewTransition']>; move: Move } | undefined;
/** Applies a React update inside a view transition; `move` picks the choreography. */
export function transition(update: () => void, move: Move = 'swap') {
  if (!document.startViewTransition || calm() || document.hidden) { update(); return; }
  root.dataset.vt = move;
  const t = document.startViewTransition(() => flushSync(update));
  const mine = running = { t, move };
  const done = () => { if (running === mine) { running = undefined; delete root.dataset.vt; } };
  t.ready.catch(() => {}); // skipped by a newer transition: the update itself still ran
  t.finished.then(done, done);
}

/** A running view transition covers the page, so a tap would be lost: end it and pass the tap on to what is under it. */
document.addEventListener('click', (e) => {
  const now = running;
  // The second half of a double click belongs to the page that has just left.
  if (!now || !e.isTrusted || e.target !== root || (e.detail > 1 && now.move !== 'swap')) return;
  now.t.skipTransition();
  void now.t.finished.catch(() => {}).then(() => document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('a,button,label,input,select,summary')?.click());
}, true);

/** Cards lean towards the pointer. One listener for the whole app; touch and Reduce Motion are left alone. */
const TILT = '.x-train-ex, .training-card, .x-card[data-metric], .x-train-hero > .x-card, .x-home-action';
let tilted: HTMLElement | null = null;
const level = () => { tilted?.style.removeProperty('--rx'); tilted?.style.removeProperty('--ry'); tilted = null; };
if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
  document.addEventListener('pointermove', (e) => {
    const el = e.pointerType === 'mouse' && !calm() ? (e.target as Element).closest?.<HTMLElement>(TILT) ?? null : null;
    if (el !== tilted) { level(); tilted = el; }
    if (!el) return;
    const r = el.getBoundingClientRect();
    const reach = Math.min(1, 340 / Math.max(r.width, r.height)) * 9; // the same edge travel on small and wide cards
    el.style.setProperty('--rx', `${(((e.clientY - r.top) / r.height - 0.5) * -reach).toFixed(2)}deg`);
    el.style.setProperty('--ry', `${(((e.clientX - r.left) / r.width - 0.5) * reach).toFixed(2)}deg`);
  }, { passive: true });
  root.addEventListener('pointerleave', level);
}

/** True once the element nears the viewport, for work that can wait until then. */
export function useNearViewport<T extends Element>(margin = '300px') {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    if (!('IntersectionObserver' in window)) { setNear(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { setNear(true); io.disconnect(); } }, { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [near, margin]);
  return [ref, near] as const;
}

/** Slides one highlight between the links of a navigation: the current link's place, as --sx and --sw on the element. */
export function useSlider<T extends HTMLElement>(current: string) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const place = () => {
      const on = el.querySelector<HTMLElement>('[aria-current]');
      el.style.setProperty('--sx', `${on?.offsetLeft ?? 0}px`); el.style.setProperty('--sw', `${on?.offsetWidth ?? 0}px`);
    };
    place();
    const ro = new ResizeObserver(place); // fonts, language and window size change the widths
    ro.observe(el);
    const ready = requestAnimationFrame(() => { el.dataset.slide = ''; });
    return () => { ro.disconnect(); cancelAnimationFrame(ready); };
  }, [current]);
  return ref;
}
