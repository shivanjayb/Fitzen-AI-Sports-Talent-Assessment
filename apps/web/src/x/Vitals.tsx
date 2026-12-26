import scene from './art/clouds.webp';
import { transition } from '../app/motion';
import { RouteAction } from '../Controls';
import { GlassSegmented } from '@zakisheriff/liquid-glass';
import { useId, useState } from 'react';
import { METRICS, dayStart, fmt, mean, pointsFor, useDataVersion, useSampleMode, versusAverage, type Point } from './sample';
import { Card, CardHead, Icon, MetricTile, PageHead, Stat, useExplore } from './ui';
import { RECOVERY_FORMULA, recoveryDays } from './recovery';
import { readGoals } from './sleepGoals';

const TILES = ['rhr', 'spo2', 'hrv', 'resp', 'skin', 'steps', 'active', 'strain', 'burned', 'hr'];
const GROUP = ['recovery', ...TILES];
const TICKS = [1, 4, 7, 10, 13];
/** Local midnight n calendar days ago (not n × 24 h, which drifts an hour across a DST change). */
const daysAgo = (n: number) => { const t = dayStart(); return new Date(t.getFullYear(), t.getMonth(), t.getDate() - n); };
const dayLabel = (d: Date) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

const ManageSources = () => <RouteAction className="x-btn ghost" to="/integrations">Manage sources<Icon name="arrow" /></RouteAction>;
/** Last 30 days of recovery: device values where recorded, otherwise the Fitzen estimate. */
function recoveryPoints(sample: boolean): { pts: Point[]; estimated: boolean } {
  const days = Array.from({ length: 30 }, (_, i) => daysAgo(29 - i));
  const readings = recoveryDays(days, (id) => pointsFor(id, 60, sample), readGoals().sleep);
  const pts = days.flatMap((date, i) => { const r = readings[i]; return r ? [{ date, value: r.value }] : []; });
  return { pts, estimated: readings.some((r) => r?.estimate) };
}

function RecoveryHero({ month, estimated }: { month: Point[]; estimated: boolean }) {
  const { open } = useExplore();
  const clip = `x-above-${useId().replace(/:/g, '')}`;
  const cutoff = +daysAgo(13);
  const pts = month.filter((p) => +p.date >= cutoff), vals = pts.map((p) => p.value), n = vals.length;
  const avg = mean(vals), sd = Math.sqrt(mean(vals.map((v) => (v - avg) ** 2)));
  const lo = Math.min(...vals, avg - sd), hi = Math.max(...vals, avg + sd);
  const X = (i: number) => (n > 1 ? i / (n - 1) : 1) * 100, Y = (v: number) => 92 - ((v - lo) / (hi - lo || 1)) * 84;
  const vs = versusAverage('recovery', month), avg30 = mean(month.map((p) => p.value));
  const lastDate = pts[n - 1]!.date, today = +lastDate === +dayStart();
  const trace = vals.map((v, i) => `${X(i)},${Y(v)}`).join(' ');
  const avgY = Y(avg), bandTop = Y(avg + sd), bandBottom = Y(avg - sd);
  return <Card className="x-vitals-hero">
    <CardHead title={<>Recovery <span className="x-vitals-muted">· 14 days</span></>} badge={month.length > 1 ? vs.text : undefined} badgeTitle={vs.title}
      onOpen={estimated ? undefined : () => open('recovery', GROUP)} openLabel={`Open Recovery details (${vs.title})`} />
    <Stat value={fmt(vs.last)} unit="%" big={72} />
    <span className="x-caption">{today ? 'Today' : dayLabel(lastDate)} · {month.length > 1 ? vs.title : 'First reading'}</span>
    {estimated && <p className="x-vitals-estimate"><b>Fitzen estimate</b> {RECOVERY_FORMULA.replace('Fitzen estimate: ', '')}</p>}
    <div className="x-vitals-trend">
      <div className="x-vitals-plot">
        {[avg + sd, avg, avg - sd].map((v, k) => <span key={k} className="x-vitals-axis" style={{ top: `${Y(v)}%` }}>{Math.round(v)}</span>)}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`Recovery over the last ${n} recorded days`}>
          <defs><clipPath id={clip}><rect x={0} y={0} width={100} height={avgY} /></clipPath></defs>
          {TICKS.map((i) => <line key={i} x1={X(i)} x2={X(i)} y1={0} y2={100} stroke="currentColor" strokeOpacity={.1} strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
          <g opacity={.16}>{Array.from({ length: 180 }, (_, k) => {
            const x = ((k + .5) / 180) * 100;
            return <line key={k} x1={x} x2={x} y1={bandTop} y2={bandBottom} stroke="currentColor" strokeWidth={1.2} strokeOpacity={.25 + ((k * 37) % 75) / 100} vectorEffect="non-scaling-stroke" />;
          })}</g>
          <polygon points={`0,${avgY} ${trace} 100,${avgY}`} fill="var(--x-accent)" opacity={.38} clipPath={`url(#${clip})`} />
          <polyline points={trace} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <i className="x-vitals-now" style={{ left: '100%', top: `${Y(vals[n - 1]!)}%` }} />
      </div>
      <div className="x-vitals-dates">{TICKS.filter((i) => i < n).map((i) => <span key={i} style={{ left: `${X(i)}%` }}>{dayLabel(pts[i]!.date)}</span>)}</div>
    </div>
    <div className="x-legend x-vitals-legend"><span><i className="t-accent" />Above your 14-day average</span><span><i className="x-vitals-band-key" />Your usual range</span></div>
    <div className="x-vitals-cells">
      <span><small>14-day low</small><b>{fmt(Math.min(...vals))}<small>%</small></b></span>
      <span><small>14-day high</small><b>{fmt(Math.max(...vals))}<small>%</small></b></span>
      <span><small>Days recorded</small><b>{n}<small>of 14</small></b></span>
    </div>
    <div className="x-vitals-foot"><span>30-day avg <b>{fmt(avg30)}</b> %</span></div>
  </Card>;
}

const sections = [
  { title: 'Recovery', ids: ['rhr', 'hrv'] },
  { title: 'Heart & lungs', ids: ['hr', 'spo2', 'resp', 'skin'] },
  { title: 'Activity', ids: ['steps', 'active', 'strain', 'burned'] },
];

export default function Vitals() {
  const sample = useSampleMode();
  useDataVersion();
  const [section, setSection] = useState(0);
  const { pts, estimated } = recoveryPoints(sample);
  const recovery = section === 0 && pts.some(p => +p.date >= +daysAgo(13));
  const { ids } = sections[section]!;
  const available = ids.filter(id => pointsFor(id, 30, sample).length);
  const missing = ids.filter(id => !available.includes(id));
  return <div className="fz-vitals">
    <PageHead photo={scene} title="Vitals" subtitle={sample ? 'Sample data · Last 30 days' : 'Your readings over the last 30 days.'}>
      <ManageSources />
    </PageHead>
    <GlassSegmented aria-label="Vital signs" options={sections.map(s => s.title)} size="sm" value={section} onChange={(i) => transition(() => setSection(i))} />
    <div className="fz-signal-grid" key={section}>
      {recovery && <RecoveryHero month={pts} estimated={estimated} />}
      {section === 0 && !recovery && <Card className="fz-rest">
        <Icon name="heart" size={26} />
        <h2>Recovery</h2>
        <p>{pts.length ? `Last recorded on ${dayLabel(pts.at(-1)!.date)} · ${fmt(pts.at(-1)!.value)}%. ` : ''}
          Connect a source or record seven days of HRV or resting heart rate for a Fitzen estimate.</p>
      </Card>}
      {available.map(id => <MetricTile key={id} id={id} group={GROUP} />)}
      {missing.length > 0 && <Card className="fz-missing">
        <CardHead title={available.length ? 'No recent readings' : 'Waiting for readings'} />
        <ul>{missing.map(id => <li key={id}>{METRICS[id]!.label}</li>)}</ul>
        <p className="x-caption">These readings appear here when a connected source records them.</p>
      </Card>}
    </div>
  </div>;
}
