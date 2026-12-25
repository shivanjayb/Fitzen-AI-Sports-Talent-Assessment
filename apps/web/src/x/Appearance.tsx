import { applyTheme as setDocumentTheme } from '../app/theme';
import { GlassMenu, GlassSegmented, GlassSwitch } from '@zakisheriff/liquid-glass';
import { useRef, useState } from 'react';
import { transition } from '../app/motion';

const system = window.matchMedia('(prefers-color-scheme: dark)');
let preference = 'System';
try { preference = localStorage.getItem('fitzen.appearance') || (localStorage.getItem('fitzen.theme') === 'dark' ? 'Dark' : preference); } catch { /* private storage */ }
function applyTheme() {
  const dark = preference === 'Dark' || (preference === 'System' && system.matches);
  setDocumentTheme(dark ? 'dark' : 'light');
}
applyTheme();
system.addEventListener('change', applyTheme);

export function Appearance() {
  const [choice, setChoice] = useState(preference);
  const at = useRef<HTMLSpanElement>(null);
  return <span ref={at} className="fit-appearance"><GlassMenu aria-label="Appearance" icon={<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
    <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="1.6"/>
    <path d="M10 2a8 8 0 0 0 0 16Z" fill="currentColor"/>
  </svg>} items={['System','Light','Dark'].map(label => ({
    label, checked: choice === label, onSelect: () => {
      preference = label;
      // The new theme opens as a circle from this button.
      const r = at.current!.getBoundingClientRect(), root = document.documentElement.style;
      root.setProperty('--tx', `${r.x + r.width / 2}px`); root.setProperty('--ty', `${r.y + r.height / 2}px`);
      transition(() => { setChoice(label); applyTheme(); }, 'theme');
      try { localStorage.setItem('fitzen.appearance', label); } catch { /* session only */ }
    },
  }))}/></span>;
}

const glassLevels = ['Low', 'Balanced', 'Clear'];
const glassKey = 'fitzen.glassTransparency';
const enabledKey = 'fitzen.glassEnabled';
let level = 0;
let enabled = false;
try {
  enabled = localStorage.getItem(enabledKey) === 'true';
  level = Math.max(0, glassLevels.indexOf(localStorage.getItem(glassKey) ?? ''));
} catch { /* Stay solid when device storage is unavailable. */ }

function applyGlass() {
  document.documentElement.dataset.glass = enabled ? glassLevels[level]!.toLowerCase() : 'off';
}
applyGlass();

export function GlassSettings() {
  const [active, setActive] = useState(enabled);
  const [selected, setSelected] = useState(level);
  return <div className="x-account-row fit-glass-setting">
    <div className="fit-glass-title">
      <h3>Liquid Glass</h3>
      <GlassSwitch aria-label="Liquid Glass" checked={active} onChange={value => {
        enabled = value;
        setActive(value);
        applyGlass();
        try { localStorage.setItem(enabledKey, String(value)); } catch { /* session only */ }
      }} />
    </div>
    {active && <>
      <div className="x-account-copy">
        <h3>Transparency</h3>
        <p aria-live="polite">{[
          'More solid surfaces for easier reading.',
          'A soft tint with some background colour.',
          'More background shows through the glass.',
        ][selected]}</p>
      </div>
      <GlassSegmented aria-label="Liquid Glass transparency" size="sm" options={glassLevels}
        value={selected} onChange={index => {
          level = index;
          setSelected(index);
          applyGlass();
          try { localStorage.setItem(glassKey, glassLevels[index]!); } catch { /* session only */ }
        }} />
    </>}
  </div>;
}
