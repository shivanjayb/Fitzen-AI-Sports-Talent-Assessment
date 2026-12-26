import { Action, RouteAction } from '../Controls';
import { createContext, useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { GlassCard, GlassSheet, GlassSegmented } from '@zakisheriff/liquid-glass';
import { Link } from 'react-router-dom';
import { Icon, type IconName } from './Icon';
import { Gauge, Instrument, isGauge } from './Instruments';
import { METRICS, dayStart, fmt, longDate, mean, pointsFor, shortDate, useDataVersion, useSampleMode, versusAverage, type Point } from './sample';

export { Icon, type IconName };

/* ---------- building blocks ---------- */
export type Tone = 'light' | 'night' | 'pulse' | 'orange';
export const Marker = () => <span className="x-marker" aria-hidden />;
export const Soon = ({ label = 'Coming soon' }: { label?: string }) => <span className="x-soon-tag">{label}</span>;

export function Card({ tone = 'light', className = '', style, children, as = 'section', onClick, label, metric, photo, look }: {
  tone?: Tone; className?: string; style?: React.CSSProperties; children: ReactNode; as?: 'section' | 'div' | 'article'; onClick?: () => void; label?: string; metric?: string; photo?: string; look?: 'ember' | 'dawn' | 'dusk' | 'night';
}) {
  const Tag = as;
  return <Tag className={`x-card x-tile ${tone === 'light' ? '' : tone} ${className}`} style={style} onClick={onClick} aria-label={label} data-metric={metric} data-look={look} data-photo={photo ? '' : undefined} data-theme={photo || tone === 'night' || tone === 'pulse' ? 'dark' : undefined}>
    {photo ? <><img className="w-photo" src={photo} alt="" />{children}</>
      : <>{tone === 'light' && <GlassCard className="fit-pane" aria-hidden padding="0" radius="inherit" />}{children}</>}
  </Tag>;
}

export function CardHead({ title, badge, badgeTitle, onOpen, openLabel, children, level = 2 }: {
  title: ReactNode; badge?: ReactNode; badgeTitle?: string; onOpen?: () => void; openLabel?: string; children?: ReactNode; level?: 2 | 3;
}) {
  const H = level === 2 ? 'h2' : 'h3';
  return <div className="x-card-head">
    <Marker /><H>{title}</H><span className="x-spacer" />
    {children}
    {badge != null && <span className="x-badge" title={badgeTitle}>{badge}</span>}
    {onOpen && <Action className="x-icon-btn small" aria-label={openLabel ?? `Open ${typeof title === 'string' ? title : ''} details${badgeTitle ? ` (${badgeTitle})` : ''}`} onClick={(e) => { e.stopPropagation(); onOpen(); }}><Icon name="arrow" /></Action>}
  </div>;
}

export const Stat = ({ value, unit, big }: { value: ReactNode; unit?: ReactNode; big?: number }) => (
  <div className="x-stat"><b style={big ? { fontSize: big, lineHeight: `${big}px` } : undefined}>{value}</b>{unit && <small>{unit}</small>}</div>
);

/** 14-day mini chart: dotted columns (latest in orange) or a thin line with an end dot, plus the average. Colours come from CSS. */
export function MiniChart({ points, kind, digits = 0, lastLabel = 'Today', label }: {
  points: Point[]; kind: 'bars' | 'line'; digits?: number; lastLabel?: string; label: string;
}) {
  const vals = points.map((p) => p.value);
  const avg = mean(vals);
  const lo = Math.min(...vals, avg), hi = Math.max(...vals, avg);
  const span = hi - lo || 1;
  const y = (v: number) => kind === 'bars' ? 100 - ((v - lo * .6) / (hi - lo * .6)) * 96 : 92 - ((v - lo) / span) * 84;
  const avgY = y(avg);
  const n = vals.length, step = 100 / n;
  const xs = vals.map((_, i) => step * (i + .5));
  const last = vals[n - 1]!;
  return <div className="x-mini" data-kind={kind}>
    <div className="x-mini-plot" role="img" aria-label={`${label}, last ${n} days, latest ${fmt(last, digits)}, average ${fmt(avg, digits)}`}>
      {kind === 'bars'
        ? <div className="x-dots" aria-hidden>{vals.map((v, i) => <i key={i} style={{ height: `${v ? 100 - y(v) : 0}%` }} />)}</div>
        : <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <polyline points={vals.map((v, i) => `${xs[i]},${y(v)}`).join(' ')} fill="none" stroke="currentColor"
            strokeWidth={1.6} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
        </svg>}
      <span className={`x-mini-avg${avgY < 22 ? ' below' : ''}`} style={{ top: `${avgY}%` }}>avg {fmt(avg, digits)}</span>
      {kind === 'line' && <i className="x-mini-now" style={{ left: `${xs[n - 1]}%`, top: `${y(last)}%` }} />}
    </div>
    <div className="x-mini-dates"><span>{shortDate(points[0]!.date)}</span><span>{lastLabel}</span></div>
  </div>;
}

/* ---------- dialog, toast ---------- */
export function Dialog({ open, onClose, kicker, title, wide, children }: { open: boolean; onClose: () => void; kicker?: ReactNode; title: ReactNode; wide?: boolean; children: ReactNode }) {
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement;
    const root = document.getElementById('root');
    const wasInert = root?.inert;
    if (root) root.inert = true;
    return () => {
      if (root) root.inert = wasInert ?? false;
      if (previous instanceof HTMLElement) previous.focus({preventScroll:true});
    };
  }, [open]);
  return <GlassSheet open={open} onClose={onClose} aria-label={typeof title === 'string' ? title : 'Details'}>
    <section className={`x fit-dialog${wide ? ' wide' : ''}`} aria-labelledby={id}>
      <Action className="x-icon-btn x-close" aria-label="Close" onClick={onClose}><Icon name="close" /></Action>
      {kicker && <div className="x-dialog-kicker"><Marker />{kicker}</div>}
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  </GlassSheet>;
}

type ToastAction = { label: string; run: () => void };
let toastMsg = '', toastShow = false, toastAction: ToastAction | undefined, timer = 0;
const toastSubs = new Set<() => void>();
const hideToast = () => { toastShow = false; toastSubs.forEach((f) => f()); };
export function toast(message: string, action?: ToastAction) {
  toastMsg = message; toastAction = action; toastShow = true; toastSubs.forEach((f) => f());
  clearTimeout(timer);
  timer = window.setTimeout(hideToast, action ? 6000 : 2800); // longer when there is something to undo
}
export function Toast() {
  const show = useSyncExternalStore((f) => { toastSubs.add(f); return () => { toastSubs.delete(f); }; }, () => toastShow);
  return <div className="x-toast" role="status" data-show={show}>{toastMsg}
    {toastAction && <Action style={{ color: 'var(--x-accent-2)', fontWeight: 500 }} onClick={() => { toastAction!.run(); hideToast(); }}>{toastAction.label}</Action>}
  </div>;
}

/* ---------- metric explorer (shared by every section) ---------- */
interface Explore { open: (id: string, group?: string[]) => void }
const ExploreCtx = createContext<Explore>({ open: () => {} });
export const useExplore = () => useContext(ExploreCtx);

export function ExploreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ id: string; group: string[] } | null>(null);
  return <ExploreCtx.Provider value={{ open: (id, group) => setState({ id, group: group ?? [id] }) }}>
    {children}
    {state && <MetricExplorer id={state.id} group={state.group} onMove={(id) => setState({ ...state, id })} onClose={() => setState(null)} />}
  </ExploreCtx.Provider>;
}

function MetricExplorer({ id, group, onMove, onClose }: { id: string; group: string[]; onMove: (id: string) => void; onClose: () => void }) {
  const m = METRICS[id]!;
  const [days, setDays] = useState(30);
  const sample = useSampleMode(); useDataVersion();
  const pts = pointsFor(id, days, sample);
  const [sel, setSel] = useState(pts.length - 1);
  useEffect(() => setSel(pts.length - 1), [id, days, pts.length]);
  if (!pts.length) return <Dialog open onClose={onClose} kicker="Your trend" title={m.label}>
    <p className="x-empty">No {m.label.toLowerCase()} recorded in the last {days} days. Connect a watch or import a file in <Link to="/integrations">Integrations</Link>, or turn on sample data to explore.</p>
    <GlassSegmented aria-label="Time period" size="sm" options={['7 days','30 days','90 days']} value={[7,30,90].indexOf(days)} onChange={i => setDays(([7,30,90] as const)[i]!)} />
    <section className="x-explainer"><h3>What {m.label === 'HRV' ? 'HRV' : m.label.toLowerCase()} means</h3><p>{m.what}</p><p>{m.context}</p></section>
  </Dialog>;
  const i = Math.min(sel, pts.length - 1);
  const vals = pts.map((p) => p.value), avg = mean(vals);
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const X = (k: number) => 3 + (k / (pts.length - 1)) * 94, Y = (v: number) => 88 - ((v - lo) / span) * 72;
  const pct = ((pts[i]!.value - avg) / avg) * 100;
  const pos = group.indexOf(id);
  const plot = useRef<HTMLDivElement>(null);
  const pick = (clientX: number) => {
    const r = plot.current!.getBoundingClientRect();
    setSel(Math.max(0, Math.min(pts.length - 1, Math.round(((clientX - r.left) / r.width * 100 - 3) / 94 * (pts.length - 1)))));
  };
  const line = vals.map((v, k) => `${X(k)},${Y(v)}`).join(' ');
  return <Dialog open onClose={onClose} kicker={sample ? 'Sample data / Your trend' : 'Your trend'} title={m.label}>
    {group.length > 1 && <nav className="x-switch" aria-label="Metrics">
      <Action disabled={pos <= 0} onClick={() => onMove(group[pos - 1]!)}>{pos > 0 && <><Icon name="back" />{METRICS[group[pos - 1]!]!.label}</>}</Action>
      <span>{pos + 1} of {group.length}</span>
      <Action disabled={pos >= group.length - 1} onClick={() => onMove(group[pos + 1]!)}>{pos < group.length - 1 && <>{METRICS[group[pos + 1]!]!.label}<Icon name="chevron" /></>}</Action>
    </nav>}
    <div className="x-readout">
      <div><span className="date">{longDate(pts[i]!.date)}</span><div className="x-figure">{fmt(pts[i]!.value, m.digits)}<small>{m.unit}</small></div></div>
      <span className="x-badge">{Math.abs(pct) < 1 ? 'Steady' : `${pct > 0 ? '↑' : '↓'} ${Math.abs(pct).toFixed(1)}%`} vs your {days}-day average</span>
    </div>
    <GlassSegmented aria-label="Time period" size="sm" options={['7 days','30 days','90 days']} value={[7,30,90].indexOf(days)} onChange={i => setDays(([7,30,90] as const)[i]!)} />
    <div ref={plot} className="x-trend" tabIndex={0} role="slider" aria-label={`${m.label} by day`} aria-valuemin={0} aria-valuemax={pts.length - 1} aria-valuenow={i}
      aria-valuetext={`${longDate(pts[i]!.date)}: ${fmt(pts[i]!.value, m.digits)} ${m.unit}`}
      onPointerMove={(e) => pick(e.clientX)} onPointerDown={(e) => pick(e.clientX)}
      onKeyDown={(e) => { if (e.key === 'ArrowLeft') setSel(Math.max(0, i - 1)); if (e.key === 'ArrowRight') setSel(Math.min(pts.length - 1, i + 1)); }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        <defs><linearGradient id="x-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--x-accent)" stopOpacity=".28" /><stop offset="1" stopColor="var(--x-accent)" stopOpacity="0" /></linearGradient></defs>
        {[20, 45, 70, 95].map((g) => <line key={g} x1={3} x2={97} y1={g} y2={g} stroke="var(--x-line)" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
        <path d={`M${X(0)},96 L${line.replace(/ /g, ' L')} L${X(pts.length - 1)},96 Z`} fill="url(#x-fill)" />
        <polyline points={line} fill="none" stroke="var(--x-accent)" strokeWidth={1.75} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        <line x1={3} x2={97} y1={Y(avg)} y2={Y(avg)} stroke="var(--x-ink-3)" strokeDasharray="3 3" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <line x1={X(i)} x2={X(i)} y1={4} y2={96} stroke="var(--x-ink-3)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      </svg>
      <i className="x-mini-now" style={{ left: `${X(i)}%`, top: `${Y(pts[i]!.value)}%` }} />
    </div>
    <div className="x-axis"><span>{shortDate(pts[0]!.date)}</span><span>{shortDate(pts[pts.length - 1]!.date)}</span></div>
    <p className="x-hint">Move across the chart, or use ← →, to read any day.</p>
    <div className="x-stats3">
      <div><span>{days}-day average</span><strong>{fmt(avg, m.digits)}<small>{m.unit}</small></strong></div>
      <div><span>Recorded days</span><strong>{pts.length}<small>/ {days}</small></strong></div>
      <div><span>Daily range</span><strong>{fmt(lo, m.digits)} – {fmt(hi, m.digits)}</strong></div>
    </div>
    <p className="x-method">Readings from {sample ? 'Sample data' : 'your saved and imported records'}. Dashed line: the {days}-day average of daily values; missing days are left out. The change compares a day with your other days in the last {days}.</p>
    <section className="x-explainer"><h3>What {m.label === 'HRV' ? 'HRV' : m.label.toLowerCase()} means</h3><p>{m.what}</p><p>{m.context}</p></section>
  </Dialog>;
}

/** A standard metric tile: title, badge vs 30-day average, big number, 14-day mini chart, opens the explorer. */
export function MetricTile({ id, tone = 'light', group, lastLabel, className, style, photo, children }: {
  id: string; tone?: Tone; photo?: string; group?: string[]; lastLabel?: string; className?: string; style?: React.CSSProperties; children?: ReactNode;
}) {
  const m = METRICS[id]!;
  const { open } = useExplore();
  const sample = useSampleMode(); useDataVersion();
  const month = pointsFor(id, 30, sample);
  const last = lastLabel ?? 'Today';
  if (!month.length) return <Card tone={tone} photo={photo} metric={id} className={`x-metric is-empty${className ? ` ${className}` : ''}`} style={style}>
    <h2 className="x-metric-title">{m.label}</h2>
    {isGauge(id) ? <div className="i-dial"><Gauge share={-1} open={id === 'strain'} /><div><Stat value="—" /></div></div> : <Stat value="—" />}
    <span className="x-caption">No readings yet</span>
    <RouteAction className="x-btn ghost small" to="/integrations">Connect a source</RouteAction>
  </Card>;
  const vs = versusAverage(id, month), latest = month[month.length - 1]!.date, gauge = isGauge(id);
  const when = sample || +latest === +dayStart() ? last : `Last recorded ${shortDate(latest)}`;
  const stat = <Stat value={fmt(vs.last, m.digits)} unit={m.unit} />;
  const dial = <Instrument id={id} points={month} digits={m.digits} label={m.label} lastLabel={sample ? last : shortDate(latest)} />;
  return <Card tone={tone} metric={id} photo={photo} className={`x-metric${className ? ` ${className}` : ''}`} style={style}>
    <h2 className="x-metric-title"><button type="button" onClick={() => open(id, group)}>{m.label}<span className="sr-only">: open details</span></button></h2>
    {gauge ? <div className="i-dial">{dial}<div>{stat}</div></div> : stat}
    <span className="x-caption">{month.length > 1 ? vs.title.replace('your 30-day average', 'your usual') : when}{when !== 'Today' && when !== 'Last night' && month.length > 1 ? `. ${when}` : ''}</span>
    {children}
    {!children && !gauge && month.length > 1 && dial}
  </Card>;
}

/** The photograph a page opens on. It hangs from the page heading, up behind the top bar and down behind the first cards. */
export const Scene = ({ photo, tall }: { photo: string; tall?: boolean }) => <div className="x-scene" data-tall={tall ? '' : undefined} aria-hidden><img src={photo} alt="" fetchPriority="high" /></div>;

/** Section heading row: h1 + optional subtitle on the left, actions on the right. */
export const PageHead = ({ title, subtitle, children, photo }: { title: string; subtitle?: ReactNode; children?: ReactNode; photo?: string }) =>
  <header className="x-page-head">{photo && <Scene photo={photo} />}<div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{children && <div className="x-page-actions">{children}</div>}</header>;
