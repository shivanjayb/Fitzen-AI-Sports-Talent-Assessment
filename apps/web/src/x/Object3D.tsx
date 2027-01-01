import { useEffect, useRef } from 'react';
import { calm } from '../app/motion';

export type Shape = 'dumbbell' | 'kettlebell' | 'medal';

/** Real-time 3D training equipment: turns slowly, follows a drag, sleeps off screen. Decorative.
    three.js is only downloaded when one is about to be seen, never in lite mode or with data saver on. */
export default function Object3D({ shape, className = '' }: { shape: Shape; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current!;
    const saver = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (document.documentElement.dataset.lite !== undefined || saver) return;
    let stop: (() => void) | undefined, gone = false;
    const near = new IntersectionObserver(([entry]) => {
      if (!entry!.isIntersecting) return;
      near.disconnect();
      void import('./equipment').then(({ mount }) => { if (!gone) stop = mount(el, shape, calm()); }).catch(() => { /* no WebGL or offline: the space stays empty */ });
    }, { rootMargin: '200px' });
    near.observe(el);
    return () => { gone = true; near.disconnect(); stop?.(); };
  }, [shape]);
  return <div ref={box} className={`x-object ${className}`} aria-hidden />;
}
