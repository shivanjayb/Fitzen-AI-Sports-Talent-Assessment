import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { exerciseById, standardReps } from '@fitzen/engines';
import { Action } from '../Controls';
import { measureOf, type SavedSession } from '../app/store';
import { transition } from '../app/motion';
import { Card, CardHead, Dialog, Icon, Stat, type IconName } from './ui';
import { dayStart, fmt, pointsFor, shortDate } from './sample';
import { sameDay } from './homeMath';
import { sleepDebt } from './sleepMath';
import { readGoals } from './sleepGoals';
import type { Reading } from './recovery';
import { PRESETS, WIDGETS, type Item, type Look, type Size } from './homeLayout';

export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const daysBack = (n: number) => { const t = dayStart(); return Array.from({ length: n }, (_, i) => new Date(t.getFullYear(), t.getMonth(), t.getDate() - (n - 1 - i))); };
const letter = (d: Date) => d.toLocaleDateString('en-GB', { weekday: 'narrow' });

const TICKS = 46;
/** `sessions` are the eligible ones, newest first. */
export function Dial({ sessions }: { sessions: SavedSession[] }) {
  const days = daysBack(7), trained = new Set(sessions.map((s) => isoDay(new Date(s.report.startedAt))));
  const count = days.filter((d) => trained.has(isoDay(d))).length;
  let streak = 0;
  for (const d = new Date(trained.has(isoDay(days[6]!)) ? days[6]! : days[5]!); trained.has(isoDay(d)); d.setDate(d.getDate() - 1)) streak++;
  return <Card className="w-dial">
    <CardHead title="Training week"><Link className="w-link" to="/history">History</Link></CardHead>
    <div className="week-dial" role="img" aria-label={`${count} of 3 training days this week`}>
      <svg viewBox="0 0 220 128" aria-hidden>{Array.from({ length: TICKS }, (_, i) => <line key={i} x1="110" x2="110" y1="6" y2={i % 15 ? 20 : 26}
        data-lit={(count > 0 && i / (TICKS - 1) <= Math.min(count, 3) / 3) || undefined} transform={`rotate(${-90 + (i * 180) / (TICKS - 1)} 110 112)`} />)}</svg>
      <p><b>{count}</b><span>of 3 training days</span></p>
    </div>
    <div className="w-foot"><span>Streak <b>{streak} {streak === 1 ? 'day' : 'days'}</b></span><span>Form <b>{sessions[0] ? sessions[0].report.formScore : '—'}</b></span></div>
  </Card>;
}

const LOGS: [string, IconName, string][] = [['Meal', 'nutrition', '/nutrition'], ['Check-in', 'journal', '/journal'], ['Sleep', 'sleep', '/sleep'], ['Session', 'train', '/train']];
export const Quick = () => <Card className="w-quick">
  <CardHead title="Quick log" />
  <div>{LOGS.map(([label, icon, to]) => <Link key={to} to={to}><Icon name={icon} />{label}</Link>)}</div>
</Card>;

export function Debt({ sample }: { sample: boolean }) {
  const goal = readGoals().sleep, days = daysBack(7);
  // Sample nights add up their stages, as the Sleep page does, so both show the same debt.
  const [first, ...rest] = (sample ? ['deep', 'rem', 'light'] : ['sleep']).map((id) => pointsFor(id, 7, sample));
  const pts = first!.map((p, i) => ({ ...p, value: rest.reduce((sum, r) => sum + r[i]!.value, p.value) }));
  const hours = days.map((d) => pts.find((p) => sameDay(p.date, d))?.value);
  const top = Math.max(goal, ...pts.map((p) => p.value));
  return <Card className="w-debt">
    <CardHead title="Sleep debt"><Link className="w-link" to="/sleep">Goal {fmt(goal, goal % 1 ? 1 : 0)} h</Link></CardHead>
    {pts.length ? <>
      <Stat value={fmt(sleepDebt(pts.map((p) => p.value), goal), 1)} unit="hours short" />
      <span className="x-caption">{pts.length} of 7 nights recorded</span>
      <div className="w-cols" role="img" aria-label={days.map((d, i) => `${shortDate(d)}: ${hours[i] === undefined ? 'not recorded' : `${hours[i]} hours`}`).join(', ')}>
        <hr style={{ bottom: `calc(20px + (100% - 20px) * ${goal / top})` }} />
        {hours.map((h, i) => <span key={i}><i className={h !== undefined && h >= goal ? 'met' : undefined} style={{ height: `${((h ?? 0) / top) * 100}%` }} /><small>{letter(days[i]!)}</small></span>)}
      </div>
    </> : <p className="x-empty x-home-grow">Log or import your sleep to see how far you are from your goal.</p>}
  </Card>;
}

export function Balance({ week, sample }: { week: (Reading | null)[]; sample: boolean }) {
  const days = daysBack(7), pts = pointsFor('strain', 7, sample);
  const strain = days.map((d) => pts.find((p) => sameDay(p.date, d))?.value);
  const both = days.flatMap((_, i) => week[i] && strain[i] !== undefined ? [strain[i]! / 21 * 100 - week[i]!.value] : []);
  const gap = both.length ? both.reduce((a, b) => a + b, 0) / both.length : 0;
  return <Card className="w-balance">
    <CardHead title="Load balance" />
    {both.length ? <>
      <div className="x-stat"><b className="w-word">{gap > 10 ? 'Heavy load' : gap < -25 ? 'Room to push' : 'In balance'}</b></div>
      <span className="x-caption">Average of {both.length} {both.length === 1 ? 'day' : 'days'} with both readings</span>
      <div className="w-cols pair" role="img" aria-label={days.map((d, i) => `${shortDate(d)}: recovery ${week[i] ? `${Math.round(week[i]!.value)}%` : 'none'}, strain ${strain[i] ?? 'none'}`).join('; ')}>
        {days.map((d, i) => <span key={i}><i style={{ height: `${week[i]?.value ?? 0}%` }} /><i className="met" style={{ height: `${((strain[i] ?? 0) / 21) * 100}%` }} /><small>{letter(d)}</small></span>)}
      </div>
      <div className="x-legend"><span><i className="t-cool" />Recovery</span><span><i className="t-accent" />Strain</span></div>
    </> : <p className="x-empty x-home-grow">Appears once a day has both a recovery and a strain reading.</p>}
  </Card>;
}

/** Five weeks of days; the deeper the colour, the more was recorded. `perDay` counts record kinds and sessions. */
export function Consistency({ perDay, sample }: { perDay: Map<string, number>; sample: boolean }) {
  const days = daysBack(35), demo = pointsFor('steps', 35, sample);
  const level = (d: Date, i: number) => sample ? Math.min(4, Math.max(1, Math.round((demo[i]?.value ?? 0) / 3000))) : Math.min(4, perDay.get(isoDay(d)) ?? 0);
  const levels = days.map(level), count = levels.filter(Boolean).length;
  return <Card className="w-heat">
    <CardHead title="Consistency" />
    <div className="w-heat-row">
      <div><Stat value={count} unit="of 35 days" /><span className="x-caption">with something recorded{sample && ' · Sample data'}</span></div>
      <div className="w-heat-grid" role="img" aria-label={`${count} of the last 35 days have a record`}>{days.map((d, i) => <i key={i} data-level={levels[i]} title={`${shortDate(d)}: ${levels[i] ? 'recorded' : 'nothing recorded'}`} />)}</div>
    </div>
  </Card>;
}

export function Bests({ sessions, photo }: { sessions: SavedSession[]; photo?: string }) {
  const top = new Map<string, { s: SavedSession; value: number; unit: string }>();
  for (const s of sessions) {
    const m = measureOf(s.report); if (!m) continue;
    const value = m.metric === 'reps' ? standardReps(s.report) ?? m.value : m.value;
    if (value > (top.get(s.report.exerciseId)?.value ?? 0)) top.set(s.report.exerciseId, { s, value, unit: m.unit });
  }
  const list = [...top].sort((a, b) => b[1].s.report.startedAt.localeCompare(a[1].s.report.startedAt)).slice(0, 4);
  return <Card className="w-bests" photo={photo}>
    <CardHead title="Personal bests" />
    {list.length ? <ul>{list.map(([id, b]) => <li key={id}><Link to={`/results/${b.s.id}`}><span>{exerciseById(id)?.name ?? id}</span><b>{fmt(b.value, b.unit === 'reps' ? 0 : 1)} <small>{b.unit}</small></b></Link></li>)}</ul>
      : <p className="x-empty x-home-grow">Your best result for each movement appears after your first assessment.</p>}
  </Card>;
}

/* ---------- customising ---------- */
const SIZE: Record<Size, string> = { s: 'Small', w: 'Wide', t: 'Tall' };
const LOOK: Record<Look, string> = { ember: 'Ember', dusk: 'Dusk', plain: 'Plain', photo: 'Photo' };

/** The controls laid over one widget while Home is being edited. */
export function Tools({ item, first, last, onMove, onStep, onRemove }: { item: Item; first: boolean; last: boolean; onMove: (by: number) => void; onStep: (what: 'size' | 'look') => void; onRemove: () => void }) {
  const name = WIDGETS[item.id]!.name;
  return <div className="w-tools" role="group" aria-label={name}>
    <button type="button" className="w-x" aria-label={`Remove ${name}`} onClick={onRemove}><Icon name="close" size={16} /></button>
    <span className="w-bar">
      <button type="button" aria-label={`Move ${name} earlier`} disabled={first} onClick={() => onMove(-1)}><Icon name="back" size={16} /></button>
      {WIDGETS[item.id]!.sizes.length > 1 && <button type="button" aria-label={`${name} size: ${SIZE[item.size]}. Change size`} onClick={() => onStep('size')}><i className={`w-shape ${item.size}`} />{SIZE[item.size]}</button>}
      <button type="button" aria-label={`${name} look: ${LOOK[item.look]}. Change look`} onClick={() => onStep('look')}><i className={`w-swatch ${item.look}`} />{LOOK[item.look]}</button>
      <button type="button" aria-label={`Move ${name} later`} disabled={last} onClick={() => onMove(1)}><Icon name="chevron" size={16} /></button>
    </span>
  </div>;
}

export function Gallery({ open, onClose, items, onToggle, onPreset }: { open: boolean; onClose: () => void; items: Item[]; onToggle: (id: string) => void; onPreset: (name: string) => void }) {
  const groups = [...new Set(Object.values(WIDGETS).map((w) => w.group))], on = new Set(items.map((x) => x.id));
  const [picked, setPicked] = useState('');
  return <Dialog open={open} onClose={onClose} wide kicker={`${items.length} on Home`} title="Widgets">
    <div className="w-presets" role="group" aria-label="Start from a layout">{Object.keys(PRESETS).map((name) => <Action key={name} type="button" className="x-chip" aria-pressed={picked === name} onClick={() => { setPicked(name); onPreset(name); }}>{name}</Action>)}</div>
    {groups.map((g): ReactNode => <section key={g} className="w-group"><h3>{g}</h3><ul>
      {Object.entries(WIDGETS).filter(([, w]) => w.group === g).map(([id, w]) => <li key={id}>
        <button type="button" aria-pressed={on.has(id)} data-look={w.look} onClick={() => { setPicked(''); onToggle(id); }}>
          <span><b>{w.name}</b><small>{w.about}</small></span><i aria-hidden><Icon name="plus" size={16} /></i>
        </button></li>)}
    </ul></section>)}
    <div className="x-dialog-footer"><span /><Action type="button" className="x-btn" onClick={() => transition(onClose)}>Arrange Home</Action></div>
  </Dialog>;
}
