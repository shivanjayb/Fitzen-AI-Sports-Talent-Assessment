import { memo } from 'react';
import { useLocation } from 'react-router-dom';

// Decorative contours only. Never use athlete readings for background artwork.
const lines = Array.from({ length: 26 }, (_, i) => i);
export const Contour = memo(function Contour() {
  const { pathname } = useLocation();
  const team = /^\/(admin|coach|messages|compete)/.test(pathname);
  const records = /^\/(reports|history|progress|validation)/.test(pathname);
  return <svg className="pf-contour" aria-hidden="true" focusable="false" viewBox="0 0 680 180" preserveAspectRatio="xMidYMid slice" fill="none">
    {lines.map(i => <path key={i} stroke="currentColor" opacity={0.2 + i * .029} strokeWidth={i === 25 ? 2 : 1} d={
      team ? `M 0 ${185-i*3} L ${290+i*6} ${130-i*5} l 90 75 270 -190`
      : records ? `M0 ${190-i*4} Q250 ${230-i*8} ${352+i*4} ${69-i*6} T710 ${75+i*5}`
      : `M0 ${130-i*2} C210 ${195-i*9} 290 ${-140+i*10} 425 ${70+i*3} S610 ${255-i*10} 720 30`
    } />)}
  </svg>;
});
