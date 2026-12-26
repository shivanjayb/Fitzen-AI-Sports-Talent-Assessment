import { fmt, mean, shortDate, type Point } from './sample';

/** Each signal is read on its own instrument, so a page of them never looks like one chart repeated. */
type Kind = 'ring' | 'arc' | 'bars' | 'line' | 'dots' | 'ruler';
const KIND: Record<string, Kind> = {
  recovery: 'ring', efficiency: 'ring', performance: 'ring', strain: 'arc', hr: 'dots',
  steps: 'bars', active: 'bars', burned: 'bars', sleep: 'bars', deep: 'bars', rem: 'bars', light: 'bars', awake: 'bars',
  hrv: 'line', weight: 'line', rhr: 'ruler', spo2: 'ruler', resp: 'ruler', skin: 'ruler',
};
export const kindOf = (id: string): Kind => KIND[id] ?? 'bars';
/** The number sits inside these two. */
export const isGauge = (id: string) => kindOf(id) === 'ring' || kindOf(id) === 'arc';

const TOP: Record<string, number> = { strain: 21 };
const weekday = (d: Date) => d.toLocaleDateString('en-GB', { weekday: 'narrow' });

/** Ticks around a centre: a full ring for percentages, a dial open at the bottom for a scale. */
export function Gauge({ share, open }: { share: number; open?: boolean }) {
  const n = open ? 55 : 72, sweep = open ? 270 : 360 - 360 / n, from = open ? -135 : 0, lit = Math.round(share * (n - 1));
  return <svg className="i-gauge" viewBox="0 0 200 200" aria-hidden>{Array.from({ length: n }, (_, i) =>
    <line key={i} x1="100" x2="100" y1={i === lit ? 0 : 7} y2="23" data-lit={i <= lit || undefined} data-now={i === lit || undefined} transform={`rotate(${from + (i * sweep) / (n - 1)} 100 100)`} />)}</svg>;
}

export function Instrument({ id, points, digits, label, lastLabel }: { id: string; points: Point[]; digits: number; label: string; lastLabel: string }) {
  const kind = kindOf(id), all = points.map((p) => p.value), last = all.at(-1)!, avg = mean(all);
  if (kind === 'ring' || kind === 'arc') return <Gauge share={Math.min(1, last / (TOP[id] ?? 100))} open={kind === 'arc'} />;
  const recent = points.slice(kind === 'bars' ? -7 : kind === 'dots' ? -30 : -14), vals = recent.map((p) => p.value);
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const aria = { role: 'img', 'aria-label': `${label}, last ${recent.length} days, latest ${fmt(last, digits)}, average ${fmt(mean(vals), digits)}` };
  const ends = <div className="i-ends"><span>{shortDate(recent[0]!.date)}</span><span>{lastLabel}</span></div>;

  if (kind === 'bars') return <div className="i-bars" {...aria}>{recent.map((p, i) =>
    <span key={i} title={`${shortDate(p.date)}: ${fmt(p.value, digits)}`}><i style={{ '--h': hi ? Math.max(.06, p.value / hi) : .06 } as React.CSSProperties} /><small>{weekday(p.date)}</small></span>)}</div>;

  if (kind === 'dots') return <div className="i-dots" {...aria}><div>{recent.map((p, i) =>
    <i key={i} title={`${shortDate(p.date)}: ${fmt(p.value, digits)}`} style={{ '--n': 2 + Math.round(((p.value - lo) / span) * 5) } as React.CSSProperties} />)}</div>{ends}</div>;

  if (kind === 'ruler') {
    // The scale runs over the person's own month; the band is where most of their days fall.
    const sd = Math.sqrt(mean(all.map((v) => (v - avg) ** 2))), a = Math.min(...all), b = Math.max(...all), pad = (b - a || 1) * .12;
    const x = (v: number) => Math.min(100, Math.max(0, ((v - a + pad) / (b - a + pad * 2 || 1)) * 100));
    return <div className="i-ruler" role="img" aria-label={`${label} ${fmt(last, digits)}. Your last ${all.length} days ran from ${fmt(a, digits)} to ${fmt(b, digits)}, usually ${fmt(avg - sd, digits)} to ${fmt(avg + sd, digits)}`}>
      <div><em style={{ left: `${x(avg - sd)}%`, right: `${100 - x(avg + sd)}%` }} /><i style={{ left: `${x(last)}%` }} /></div>
      <div className="i-ends"><span>{fmt(a, digits)}</span><span>Your usual {fmt(avg - sd, digits)}–{fmt(avg + sd, digits)}</span><span>{fmt(b, digits)}</span></div>
    </div>;
  }

  const X = (i: number) => (i / Math.max(1, vals.length - 1)) * 100, Y = (v: number) => 88 - ((v - lo) / span) * 76;
  // A smooth path through every reading: control points sit level with their own reading.
  const path = vals.map((v, i) => i ? `C${(X(i - 1) + X(i)) / 2},${Y(vals[i - 1]!)} ${(X(i - 1) + X(i)) / 2},${Y(v)} ${X(i)},${Y(v)}` : `M0,${Y(v)}`).join('');
  return <div className="i-line" {...aria}><div>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden><path className="i-path" pathLength={1} d={path} /></svg>
    <i style={{ top: `${Y(last)}%` }} /></div>{ends}</div>;
}
