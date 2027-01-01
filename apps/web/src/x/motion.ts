/** Page, tab and theme transitions on the browser's own View Transitions API. Unsupported browsers, lite mode and
    reduced motion get the plain instant change. The look of each kind lives in motion.css under html[data-vt]. */
import { flushSync } from 'react-dom';

type Kind = 'page' | 'tab' | 'theme';
type ViewTransition = { finished: Promise<void>; ready: Promise<void>; skipTransition(): void };
const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const still = () => calm.matches || root.dataset.lite !== undefined;

let current: ViewTransition | undefined;
export function morph(update: () => void, kind: Kind, direction = 0): ViewTransition | undefined {
  const start = (document as { startViewTransition?: (f: () => void) => ViewTransition }).startViewTransition;
  if (!start || still() || document.visibilityState !== 'visible') { update(); return undefined; }
  current?.skipTransition(); // a second click never waits for the first animation
  root.dataset.vt = kind;
  root.style.setProperty('--vt-dir', String(direction));
  const mine = current = start.call(document, () => flushSync(update));
  mine.ready.catch(() => {}); // skipped by a newer one
  void mine.finished.catch(() => {}).then(() => { if (current === mine) { current = undefined; delete root.dataset.vt; } });
  return mine;
}

/** The new theme opens as a circle from wherever the person last pressed. */
let press = { x: innerWidth - 60, y: 40 };
addEventListener('pointerdown', (e) => { press = { x: e.clientX, y: e.clientY }; }, { passive: true, capture: true });
export function revealTheme(update: () => void) {
  const { x, y } = press;
  const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  void morph(update, 'theme')?.ready.then(() => root.animate(
    { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${reach}px at ${x}px ${y}px)`] },
    { duration: 520, easing: 'cubic-bezier(.77,0,.175,1)', pseudoElement: '::view-transition-new(root)' }), () => {});
}

/** The tapped exercise photo grows into the photo at the top of its page. */
addEventListener('click', (e) => {
  const link = (e.target as Element).closest?.('a[href^="/exercise/"]');
  const photo = link?.closest('article,.x-card,.training-card,a')?.querySelector<HTMLElement>('.photo');
  if (!photo || document.querySelector('.detail-hero')) return;
  photo.style.viewTransitionName = 'exercise-photo';
  setTimeout(() => { photo.style.viewTransitionName = ''; }, 900);
}, { capture: true });

/** Cards lean a few degrees toward the pointer. Mouse only; one element at a time. */
const LEAN = '.x-home-tile:not(.is-editing),.x-train-ex,.training-card,.spotlight,.step-card,.x-reports-grid>.x-card,.fz-signal-grid>.x-card:not(.x-vitals-hero),.x-train-hero>.x-card,.x-account-view';
if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
  let card: HTMLElement | null = null, frame = 0;
  const rest = () => { card?.removeAttribute('data-lean'); card?.style.removeProperty('transform'); card = null; };
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || still()) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const next = (e.target as Element).closest?.<HTMLElement>(LEAN) ?? null;
      if (next !== card) { rest(); card = next; }
      if (!card) return;
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      const most = Math.min(7, 1700 / r.width); // wide cards lean less
      card.dataset.lean = '';
      card.style.transform = `perspective(900px) rotateX(${(-y * most).toFixed(2)}deg) rotateY(${(x * most).toFixed(2)}deg)`;
    });
  }, { passive: true });
  document.addEventListener('pointerleave', rest);
}
