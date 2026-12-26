import { GlassRow, Action, Field, RouteAction } from '../Controls';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { EXERCISES, assessEvidence, exerciseById, summarizeReport } from '@fitzen/engines';
import { Athlete } from '../app/Figure';
import { getHistory, getProfile, isEligibleSession, measureOf, type SavedSession } from '../app/store';
import { deleteWellnessRecord, getWellnessRecords, saveWellnessRecord, subscribeWellness, validateWellness, wellnessToday, type WellnessInput, type WellnessRecord } from '../app/wellnessStore';
import { Card, CardHead, Dialog, Icon, MetricTile, MiniChart, Stat, toast, useExplore } from './ui';
import { METRICS, dayStart, fmt, pointsFor, realSeries, setSampleMode, shortDate, useDataVersion, useSampleMode, versusAverage, type Point } from './sample';
import { changeText, energyOn, sameDay, weekCompare } from './homeMath';
import { RECOVERY_FORMULA, readiness, recoveryDays, type Reading } from './recovery';
import { readGoals } from './sleepGoals';
import { transition } from '../app/motion';
import { useFreshPulse } from './wearables/useLiveHeartRate';
import { moveTo, newItem, preset, readLayout, step, type Item } from './homeLayout';
import { Balance, Bests, Consistency, Debt, Dial, Gallery, Quick, Tools, daysBack, isoDay } from './Widgets';
import run from './art/run.webp';
import strength from './art/strength.webp';
import jump from './art/jump.webp';
import night from './art/night.webp';
import food from './art/food.webp';

const HOME = ['recovery', 'hrv', 'rhr', 'sleep', 'strain', 'hr'];
const NEWS_GROUP = [...HOME, 'deep', 'steps'];
const LAYOUT_KEY = 'fitzen-home-widgets';
const OLD_LAYOUT_KEY = 'fitzen-home-layout';
const PHOTO: Record<string, string> = { day: jump, sleep: night, train: run, calories: food, bests: strength };
const MOODS = ['', 'Rough', 'Low', 'Okay', 'Good', 'Great']; // same words as Journal
const SAMPLE_MOODS = ['Good', 'Low', 'Good', 'Great', 'Okay', 'Good'];
const SUMMARY = ['rhr', 'spo2', 'hrv', 'sleep', 'recovery', 'resp', 'skin', 'performance', 'efficiency', 'deep', 'rem', 'light', 'awake', 'steps', 'active', 'strain', 'burned', 'hr'];
const MOVERS = ['hrv', 'rhr', 'sleep', 'deep', 'steps', 'strain', 'resp', 'spo2'];
const recordDate = (date: string) => new Date(`${date}T12:00:00`);

function loadLayout(): Item[] {
  const read = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
  return readLayout(read(LAYOUT_KEY), read(OLD_LAYOUT_KEY));
}

function useWellness() {
  const [records, setRecords] = useState(getWellnessRecords);
  useEffect(() => subscribeWellness(() => setRecords(getWellnessRecords())), []);
  return records;
}

export default function Home() {
  const sample = useSampleMode(); useDataVersion();
  const records = useWellness(), pulse = useFreshPulse();
  const week = recoveryDays(daysBack(7), (id) => pointsFor(id, 60, sample), readGoals().sleep), today = week[6] ?? null;
  const [sessions] = useState(() => getHistory().slice().sort((a, b) => b.report.startedAt.localeCompare(a.report.startedAt)));
  const real = sessions.filter(isEligibleSession);
  const [saved, setSaved] = useState(loadLayout);
  const [draft, setDraft] = useState<Item[] | null>(null);
  const [gallery, setGallery] = useState(false);
  const [summary, setSummary] = useState(false);
  const [drag, setDrag] = useState<{ id: string; over?: string } | null>(null);

  const items = draft ?? saved;
  const edit = (f: (d: Item[]) => Item[]) => transition(() => setDraft((d) => d && f(d)));
  const finish = (keep: boolean) => {
    if (keep && draft) {
      try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(draft)); } catch { /* private mode: the layout lasts this visit */ }
      setSaved(draft); toast('Home saved.');
    }
    transition(() => setDraft(null));
  };

  const perDay = new Map<string, number>();
  for (const k of new Set([...records.map((r) => `${r.date}|${r.kind}`), ...sessions.map((s) => `${isoDay(new Date(s.report.startedAt))}|session`)])) { const d = k.split('|')[0]!; perDay.set(d, (perDay.get(d) ?? 0) + 1); }

  const render = ({ id, look }: Item) => {
    const photo = look === 'photo' ? PHOTO[id] : undefined;
    switch (id) {
      case 'day': return <MonthCard photo={photo} sample={sample} records={records} sessions={sessions} week={week} />;
      case 'calories': return <Calories photo={photo} sample={sample} records={records} />;
      case 'weight': return <Weight sample={sample} records={records} />;
      case 'week': return <Week sample={sample} records={records} sessions={sessions} recovery={week} onSummary={() => setSummary(true)} />;
      case 'train': return <TrainNow photo={photo} today={today} />;
      case 'report': return <LatestReport session={sessions[0]} />;
      case 'progress': return <ProgressCard sessions={sessions} />;
      case 'demo': return <Demo />;
      case 'dial': return <Dial sessions={real} />;
      case 'quick': return <Quick />;
      case 'debt': return <Debt sample={sample} />;
      case 'balance': return <Balance week={week} sample={sample} />;
      case 'consistency': return <Consistency perDay={perDay} sample={sample} />;
      case 'bests': return <Bests sessions={real} photo={photo} />;
    }
    const cls = `x-home-tile x-home-m-${id}`;
    if (id === 'recovery' && !realSeries('recovery', 30).length && !sample) return week.some((r) => r) ? <EstimateTile week={week} className={cls} /> : <GetStarted className={cls} />;
    return <MetricTile id={id} photo={photo} group={HOME.includes(id) ? HOME : [id]} lastLabel={id === 'sleep' ? 'Last night' : undefined} className={cls}>
      {id === 'sleep' && <Stages sample={sample} />}
    </MetricTile>;
  };

  const weekAgo = isoDay(daysBack(7)[0]!);
  const checkins = records.filter((r) => r.kind === 'journal' && r.date >= weekAgo).length;
  const now = new Date(), hour = now.getHours(), name = getProfile().name.trim().split(' ')[0];

  return <>
    {draft ? <div className="w-editbar" role="region" aria-label="Customise Home">
      <h1>Customise Home</h1><span>Drag widgets or use their arrows to reorder. Change size and look on each one.</span>
      <Action type="button" className="x-chip" onClick={() => setGallery(true)}><Icon name="plus" />Add widgets</Action>
      <Action type="button" className="x-chip" onClick={() => finish(false)}>Cancel</Action>
      <Action type="button" className="x-btn small" onClick={() => finish(true)}>Done</Action>
    </div> : <div className="day-intro">
      <div><h1>Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}{name && <>, <em>{name}</em></>}</h1>
        <p>{now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}{pulse && <> · <Link to="/integrations">Live {pulse.bpm} bpm{pulse.above && ', personal limit reached'}</Link></>}</p></div>
      <div className="w-intro">
        <Action type="button" className="x-chip" onClick={() => transition(() => setDraft(saved))}><Icon name="pencil" />Customise</Action>
        <RouteAction className="x-btn small" to="/train">Start session</RouteAction>
      </div>
    </div>}
    <div className="x-home-grid" data-editing={draft ? '' : undefined}>
      {items.map((item, i) => <div key={item.id} className={`w w-${item.size}`} data-w={item.id} data-look={item.look} data-over={(drag?.over === item.id && drag.id !== item.id) || undefined}
        style={draft ? { viewTransitionName: `w-${item.id}` } : undefined} draggable={!!draft}
        onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', item.id); setDrag({ id: item.id }); }}
        onDragOver={(e) => { if (drag) { e.preventDefault(); if (drag.over !== item.id) setDrag({ ...drag, over: item.id }); } }}
        onDrop={(e) => { if (!drag) return; e.preventDefault(); edit((d) => moveTo(d, drag.id, i)); setDrag(null); }}
        onDragEnd={() => setDrag(null)}>
        <div className="w-body" {...(draft ? { inert: '' } : {})}>{render(item)}</div>
        {draft && <Tools item={item} first={i === 0} last={i === items.length - 1} onMove={(by) => edit((d) => moveTo(d, item.id, i + by))}
          onStep={(what) => edit((d) => d.map((x) => x.id === item.id ? step(x, what) : x))} onRemove={() => edit((d) => d.filter((x) => x.id !== item.id))} />}
      </div>)}
      {draft && <button type="button" className="w w-s w-add" onClick={() => setGallery(true)}><Icon name="plus" size={26} />Add widgets</button>}
    </div>
    {!items.length && !draft && <p className="x-empty">Home is empty. Choose Customise to add widgets.</p>}
    <Gallery open={gallery} onClose={() => setGallery(false)} items={items} onPreset={(p) => setDraft(preset(p))}
      onToggle={(id) => setDraft((d) => d && (d.some((x) => x.id === id) ? d.filter((x) => x.id !== id) : [...d, newItem(id)]))} />
    <Summary open={summary} onClose={() => setSummary(false)} sample={sample} checkins={checkins} />
  </>;
}

/** Last night's stages, only when the newest sleep record carries them (sample data or a watch import). */
function Stages({ sample }: { sample: boolean }) {
  const night = pointsFor('sleep', 30, sample).at(-1);
  const stages = ['deep', 'rem', 'light'].map((id) => pointsFor(id, 30, sample).at(-1));
  if (!night || stages.some((p) => !p || +p.date !== +night.date)) return null;
  const [d, r, l] = stages.map((p) => p!.value) as [number, number, number];
  return <>
    <div className="x-home-stages" role="img" aria-label={`Deep ${d} hours, REM ${r} hours, Light ${l} hours`}>
      <i className="t-accent" style={{ flex: d }} /><i className="t-violet" style={{ flex: r }} /><i className="t-blue" style={{ flex: l }} />
    </div>
    <div className="x-legend"><span><i className="t-accent" />Deep {fmt(d, 1)} h</span><span><i className="t-violet" />REM {fmt(r, 1)} h</span><span><i className="t-blue" />Light {fmt(l, 1)} h</span></div>
  </>;
}

/** Recovery with no device value: the Fitzen estimate from HRV, resting heart rate and sleep. */
function EstimateTile({ week, className }: { week: (Reading | null)[]; className: string }) {
  const pts: Point[] = daysBack(7).flatMap((date, i) => { const r = week[i]; return r ? [{ date, value: r.value }] : []; });
  const last = pts.at(-1)!;
  return <Card metric="recovery" className={className}>
    <CardHead title="Recovery" badge="Fitzen estimate" badgeTitle={RECOVERY_FORMULA} />
    <Stat value={fmt(last.value)} unit="%" />
    <span className="x-caption" title={RECOVERY_FORMULA}>{+last.date === +dayStart() ? 'Today' : shortDate(last.date)} · from your HRV, resting heart rate and sleep</span>
    {pts.length > 1 && <MiniChart points={pts} kind="bars" lastLabel={shortDate(last.date)} label="Recovery estimate" />}
  </Card>;
}

function GetStarted({ className }: { className: string }) {
  return <Card metric="recovery" className={`${className} x-home-start`}>
    <CardHead title="Get started" />
    <ol className="x-home-steps">
      <li><Link to="/integrations"><b>1</b>Import from your wearable</Link></li>
      <li><Link to="/journal"><b>2</b>Write your first check-in</Link></li>
      <li><Link to="/nutrition"><b>3</b>Log a meal</Link></li>
    </ol>
    <Action className="x-text-button" onClick={() => setSampleMode(true)}>Or explore with sample data</Action>
  </Card>;
}

function MonthCard({ photo, sample, records, sessions, week }: { photo?: string; sample: boolean; records: WellnessRecord[]; sessions: SavedSession[]; week: (Reading | null)[] }) {
  const rec = week[6] ?? null, lastIdx = week.map((r) => !!r).lastIndexOf(true);
  const { open } = useExplore();
  const days = daysBack(10), today = days[9]!;
  const recorded = new Set([...records.map((r) => r.date), ...sessions.map((s) => isoDay(new Date(s.report.startedAt)))]);
  const score = rec ? Math.round(rec.value) : 0;
  const [head, advice] = !rec ? ['Your day', lastIdx >= 0 ? `Today’s recovery is not in yet; your latest was ${Math.round(week[lastIdx]!.value)}% on ${shortDate(daysBack(7)[lastIdx]!)}. Import or sync today’s data to update your brief.`
    : 'Write a check-in or record a session and your daily brief builds from your own records. Recovery appears after 7 days of HRV or resting heart rate.']
    : score >= 67 ? ['Ready day', 'Your body looks ready. A harder session or an assessment fits today.']
      : score >= 34 ? ['Steady day', 'Train at a moderate effort and notice how you feel as the day goes on.']
        : ['Easy day', 'Keep it light today: mobility, a walk and an early night.'];
  const news = MOVERS.flatMap((id) => {
    const pts = pointsFor(id, 30, sample);
    if (pts.length < 2 || +pts.at(-1)!.date < +days[8]!) return [];
    const vs = versusAverage(id, pts);
    return vs.text === 'Steady' ? [] : [{ id, vs, size: Math.abs(vs.last - vs.avg) / Math.abs(vs.avg || 1) }];
  }).sort((a, b) => b.size - a.size).slice(0, 2);
  return <Card photo={photo} className="x-home-day">
      <h2>{today.toLocaleDateString('en-GB', { month: 'long' })} <span>{today.getFullYear()}</span></h2>
      <ol className="x-home-days">{days.map((d, i) => {
        const has = sample || recorded.has(isoDay(d));
        return <li key={i} className={`${has ? 'has-data' : ''}${i === 9 ? ' today' : ''}`} aria-label={`${shortDate(d)}: ${has ? 'data recorded' : 'no data'}${i === 9 ? ', today' : ''}`}>{String(d.getDate()).padStart(2, '0')}</li>;
      })}</ol>
      <div className="x-home-brief">
        {rec
          ? <GlassRow className="x-home-brief-head" onClick={() => open(rec.estimate ? 'hrv' : 'recovery', HOME)} title={rec.estimate ? RECOVERY_FORMULA : undefined}><b>{head}</b><span>Recovery {score}%{rec.estimate ? ' · Fitzen estimate' : ''}</span></GlassRow>
          : <Link className="x-home-brief-head" to="/journal"><b>{head}</b><span>Start with a check-in</span></Link>}
        <p>{advice}</p>
        {news.length > 0 && <ul aria-label="Changes today">{news.map((n) => <li key={n.id}>
          <GlassRow onClick={() => open(n.id, NEWS_GROUP)}><i>{n.vs.text.slice(0, 1)}</i><span>{METRICS[n.id]!.label} {n.vs.title}</span></GlassRow>
        </li>)}</ul>}
      </div>
  </Card>;
}

function Calories({ photo, sample, records }: { photo?: string; sample: boolean; records: WellnessRecord[] }) {
  const navigate = useNavigate();
  const today = wellnessToday();
  const meals = records.filter((r) => r.kind === 'nutrition' && r.date === today);
  const sum = (k: string) => meals.reduce((a, r) => a + (r.values[k] ?? 0), 0);
  const energy = sample ? { value: 2342, total: true } : energyOn(records, today), burned = energy?.value ?? null;
  const eaten = sample ? 1500 : sum('calories');
  const [p, c, f] = sample ? [102, 142, 51] : [sum('protein'), sum('carbs'), sum('fat')];
  const kcal = p * 4 + c * 4 + f * 9, pct = (g: number, per: number) => kcal ? Math.round((g * per / kcal) * 100) : 0;
  return <Card photo={photo} className="x-home-cal" onClick={() => navigate('/nutrition')}>
    <CardHead title="Calories" onOpen={() => navigate('/nutrition')} openLabel="Open Nutrition" />
    <div className="x-home-pair">
      <div><span className="x-caption">Eaten</span><Stat value={fmt(eaten)} unit="kcal" big={34} /></div>
      <div><span className="x-caption">{energy && !energy.total ? 'Active energy' : 'Burned'}</span>{burned != null ? <Stat value={fmt(burned)} unit="kcal" big={34} /> : <Stat value="—" big={34} />}</div>
    </div>
    {energy && !energy.total ? <span className="x-caption x-home-calnote">Active energy only: no source recorded your resting energy today, so there is no balance to show.</span>
    : burned != null ? <>
      <div className="x-home-calbar" role="img" aria-label={`Eaten ${eaten} of ${burned} kcal burned`}><i style={{ width: `${Math.min(100, (eaten / burned) * 100)}%` }} /></div>
      <span className="x-caption">{fmt(Math.abs(burned - eaten))} kcal {eaten <= burned ? 'under' : 'over'} what you burned{sample ? ' · Sample data' : ''}</span>
    </> : <span className="x-caption x-home-calnote">{meals.length ? `${meals.length} ${meals.length === 1 ? 'meal' : 'meals'} logged today` : 'No meals logged today'}. No burned energy recorded today; import or sync a source.</span>}
    <div className="x-legend x-home-macros">
      <span><i className="t-accent" />Protein {fmt(p)} g · {pct(p, 4)}%</span>
      <span><i className="t-violet" />Carbs {fmt(c)} g · {pct(c, 4)}%</span>
      <span><i className="t-blue" />Fat {fmt(f)} g · {pct(f, 9)}%</span>
    </div>
  </Card>;
}

const clampKg = (v: number) => Math.round(Math.min(250, Math.max(30, v)) * 10) / 10;
const PX_PER_KG = 60;
const RULER_LABELS = Array.from({ length: 221 }, (_, i) => <span key={i} className={i % 5 === 0 ? 'major' : undefined} style={{ left: i * PX_PER_KG }}>{30 + i}</span>);
const KEY_STEPS: Record<string, number> = { ArrowLeft: -.1, ArrowDown: -.1, ArrowRight: .1, ArrowUp: .1, PageDown: -1, PageUp: 1 };

function Ruler({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const drag = useRef<{ x: number; v: number } | null>(null);
  const end = () => { drag.current = null; };
  return <div className="x-home-ruler" role="slider" tabIndex={0} aria-label="Weight scale" aria-valuemin={30} aria-valuemax={250}
    aria-valuenow={value} aria-valuetext={`${value.toFixed(1)} kilograms`}
    onPointerDown={(e) => { drag.current = { x: e.clientX, v: value }; e.currentTarget.setPointerCapture(e.pointerId); }}
    onPointerMove={(e) => { if (drag.current) onChange(drag.current.v - (e.clientX - drag.current.x) / PX_PER_KG); }}
    onPointerUp={end} onPointerCancel={end}
    onKeyDown={(e) => {
      const step = KEY_STEPS[e.key];
      if (step !== undefined) { e.preventDefault(); onChange(value + step); }
      else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); onChange(e.key === 'Home' ? 30 : 250); }
    }}>
    <div className="x-home-track" style={{ transform: `translateX(${-(value - 30) * PX_PER_KG}px)` }}>{RULER_LABELS}</div>
    <span className="x-home-needle" />
  </div>;
}

function Weight({ sample, records }: { sample: boolean; records: WellnessRecord[] }) {
  const navigate = useNavigate();
  const entries = records.filter((r) => r.kind === 'body' && r.values.weight !== undefined);
  const last = entries[0], prev = last && entries.find((r) => r.date < last.date);
  let caption = 'No entry yet', badge: string | undefined, badgeTitle: string | undefined;
  if (last) {
    caption = `Last entry ${fmt(last.values.weight!, 1)} kg · ${shortDate(recordDate(last.date))}`;
    if (prev) {
      const d = last.values.weight! - prev.values.weight!;
      badge = Math.abs(d) < .05 ? 'Steady' : `${d > 0 ? '↑' : '↓'} ${fmt(Math.abs(d), 1)} kg`;
      badgeTitle = `Since ${shortDate(recordDate(prev.date))}`;
    }
  } else if (sample) {
    const [before, entry] = [daysBack(7)[0]!, daysBack(3)[0]!];
    caption = `Sample data · 71.3 kg · ${shortDate(entry)}`; badge = '↓ 0.3 kg'; badgeTitle = `Since ${shortDate(before)}`;
  }
  const [kg, setKg] = useState(() => last?.values.weight ?? (sample ? 71.3 : 70));
  const [text, setText] = useState(kg.toFixed(1));
  const [error, setError] = useState('');
  const set = (v: number) => { const k = clampKg(v); setKg(k); setText(k.toFixed(1)); };
  const save = (e: FormEvent) => {
    e.preventDefault();
    const date = wellnessToday();
    // Today's manual entry is updated, not duplicated; Undo puts the previous value back.
    const prior = records.find((r) => r.kind === 'body' && r.date === date && r.title === 'Weight' && r.values.weight !== undefined);
    const input: WellnessInput = { kind: 'body', date, title: 'Weight', note: prior?.note ?? '', unit: 'kg', values: { ...prior?.values, weight: kg }, id: prior?.id };
    const err = validateWellness(input);
    if (err) { setError(err); return; }
    try {
      const saved = saveWellnessRecord(input); setError('');
      toast(prior ? `Updated today to ${kg.toFixed(1)} kg.` : `Saved ${kg.toFixed(1)} kg for today.`, { label: 'Undo', run: () => {
        try { if (prior) saveWellnessRecord({ ...prior }); else deleteWellnessRecord(saved.id); } catch (x) { toast(x instanceof Error ? x.message : 'Could not undo.'); }
      } });
    }
    catch (x) { setError(x instanceof Error ? x.message : 'Could not save this entry.'); }
  };
  return <Card className="x-home-weight">
    <CardHead title="Weight" badge={badge} badgeTitle={badgeTitle} onOpen={() => navigate('/body')} openLabel="Open Body" />
    <span className="x-caption">{caption}</span>
    <form onSubmit={save} noValidate>
      <label className="x-home-readout">
        <span className="sr-only">Weight in kg</span>
        <Field type="text" inputMode="decimal" value={text} placeholder="70.0" title="Enter a number like 70.5" aria-invalid={!!error}
          onChange={(e) => { setText(e.target.value); const n = Number(e.target.value.replace(',', '.')); if (e.target.value.trim() && Number.isFinite(n) && n >= 30 && n <= 250) setKg(Math.round(n * 10) / 10); }}
          onBlur={() => setText(kg.toFixed(1))} />
        <span className="x-home-unit">kg</span>
      </label>
      <Ruler value={kg} onChange={set} />
      <div className="x-home-weight-foot">
        <span className="x-home-error" role="alert">{error}</span>
        <Action className="x-btn small" type="submit">Save today</Action>
      </div>
    </form>
  </Card>;
}

function Week({ sample, records, sessions, recovery, onSummary }: { sample: boolean; records: WellnessRecord[]; sessions: SavedSession[]; recovery: (Reading | null)[]; onSummary: () => void }) {
  const { open } = useExplore();
  const days = daysBack(7);
  const byDay = (kind: WellnessRecord['kind'], key: string) => days.map((d) => records.find((r) => r.kind === kind && r.date === isoDay(d) && r.values[key] !== undefined)?.values[key]);
  const at = (id: string) => { const pts = pointsFor(id, 7, sample); return days.map((d) => pts.find((p) => sameDay(p.date, d))?.value); };
  const trained = days.map((d) => sessions.filter((s) => isoDay(new Date(s.report.startedAt)) === isoDay(d)).length || undefined);
  const rows: { id: string; label: string; unit: string; values: (number | undefined)[] }[] = [
    { id: 'recovery', label: recovery.some((r) => r?.estimate) ? 'Recovery*' : 'Recovery', unit: '%', values: recovery.map((r) => r?.value) },
    { id: 'sleep', label: 'Sleep', unit: 'h', values: at('sleep') },
    { id: 'strain', label: 'Strain', unit: '', values: at('strain') },
    { id: 'sessions', label: 'Training', unit: 'sessions', values: trained },
  ];
  const realMoods = byDay('journal', 'mood').map((m) => m ? MOODS[m] : undefined);
  const moods = sample ? [...SAMPLE_MOODS, realMoods[6]] : realMoods;
  const today = (i: number) => i === 6 ? 'is-today' : undefined;
  return <Card className="x-home-week">
    <CardHead title="Your week">
      <Action className="x-text-button" onClick={onSummary}>Summary</Action>
      <RouteAction className="x-chip is-cta x-home-cta" to="/journal">Check in</RouteAction>
    </CardHead>
    <table className="x-home-week-table">
      <thead><tr>
        <th><span className="sr-only">Signal</span></th>
        {days.map((d, i) => <th key={i} scope="col" className={today(i)}>{d.toLocaleDateString('en-GB', { weekday: 'short' })} <small>{d.getDate()}</small>{i === 6 && <span className="sr-only">, today</span>}</th>)}
      </tr></thead>
      <tbody>
        {rows.map((r) => {
          const max = Math.max(1, ...r.values.map((v) => v ?? 0));
          const label = <>{r.label} {r.unit && <small>{r.unit}</small>}</>;
          return <tr key={r.id}>
            <th scope="row">{r.id === 'sessions' ? <Link className="x-home-signal" to="/progress">{label}</Link>
              : <GlassRow className="x-home-signal" onClick={() => open(r.id, HOME)}>{label}</GlassRow>}</th>
            {r.values.map((v, i) => <td key={i} className={today(i)}>{v === undefined ? <span className="x-home-none">—</span> : <><b>{fmt(v, METRICS[r.id]?.digits ?? 0)}</b><i style={{ width: `${(v / max) * 100}%` }} /></>}</td>)}
          </tr>;
        })}
        <tr>
          <th scope="row"><Link className="x-home-signal" to="/journal">Mood</Link></th>
          {moods.map((m, i) => <td key={i} className={today(i)}>
            {m ? <span className="x-home-mood" title={m}>{m}</span>
              : i === 6 ? <Link className="x-home-add" to="/journal" aria-label="Check in for today"><Icon name="plus" /></Link>
                : <span className="x-home-none">—</span>}
          </td>)}
        </tr>
      </tbody>
    </table>
    {recovery.some((r) => r?.estimate) && <p className="x-home-note" title={RECOVERY_FORMULA}>* Fitzen estimate from your HRV, resting heart rate and sleep, where no device recovery was recorded.</p>}
  </Card>;
}

function Summary({ open, onClose, sample, checkins }: { open: boolean; onClose: () => void; sample: boolean; checkins: number }) {
  const rows = open ? SUMMARY.flatMap((id) => { const w = weekCompare(pointsFor(id, 14, sample), dayStart()); return w ? [{ id, ...w }] : []; }) : [];
  return <Dialog open={open} onClose={onClose} wide kicker="Last 7 days compared with the 7 before" title="Your week, in summary">
    {rows.length ? <div className="x-home-weekly-wrap"><table className="x-home-weekly">
      <thead><tr><th scope="col">Signal</th><th scope="col">Last 7 days</th><th scope="col">7 days before</th><th scope="col">Change</th></tr></thead>
      <tbody>{rows.map(({ id, a, b, na, nb }) => {
        const m = METRICS[id]!, change = changeText(a, b, m.unit === '%');
        return <tr key={id}>
          <td><b>{m.label}</b><small>{na} of 7 days recorded{nb < 7 ? ` · ${nb} before` : ''}</small></td>
          <td><span className="x-home-weekly-value">{fmt(a, m.digits)}</span> <small>{m.unit}</small></td>
          <td>{fmt(b, m.digits)} <small>{m.unit}</small></td>
          <td><span className={`x-badge${change === 'Steady' ? '' : ' solid'}`}>{change}</span></td>
        </tr>;
      })}</tbody>
    </table></div> : <p className="x-empty">Weekly comparisons appear once your records cover both of the last two weeks.</p>}
    <p className="x-home-note">{checkins} journal check-in{checkins === 1 ? '' : 's'} this week{sample ? ' · Sample data' : ''}. Averages of the days recorded. A change describes a difference, not whether it is good or bad.</p>
  </Dialog>;
}

/* ---------- Fitzen's own row ---------- */
function TrainNow({ photo, today }: { photo?: string; today: Reading | null }) {
  return <Card photo={photo} className="x-home-train">
    <CardHead title="Train now" />
    {today && <p className="x-caption x-home-ready" title={today.estimate ? RECOVERY_FORMULA : undefined}>Recovery {Math.round(today.value)}%{today.estimate ? ' (Fitzen estimate)' : ''} · {readiness(today.value)}</p>}
    <div className="x-home-actions">
      <Link className="x-home-action" to="/train"><span><Icon name="camera" /></span><b>Start live session</b><small>Pose tracking with your camera</small></Link>
      <Link className="x-home-action" to="/train?upload=1"><span><Icon name="upload" /></span><b>Analyse a video</b><small>From a file, offline</small></Link>
    </div>
    <p className="x-caption x-home-private"><Icon name="shield" size={13} />Camera processing stays on your device.</p>
  </Card>;
}

function LatestReport({ session: s }: { session?: SavedSession }) {
  const navigate = useNavigate();
  if (!s) return <Card className="x-home-report">
    <CardHead title="Latest report" />
    <p className="x-empty x-home-grow">Your first assessment appears here.</p>
    <RouteAction className="x-btn small x-home-push" to="/train">Start an assessment</RouteAction>
  </Card>;
  const m = measureOf(s.report), ex = exerciseById(s.report.exerciseId), evidence = assessEvidence(ex, s.report, s.view);
  const focus = isEligibleSession(s) ? summarizeReport(ex, s.report, evidence).focus?.title : undefined;
  return <Card className="x-home-report">
    <CardHead title="Latest report" badge={s.source === 'video' ? 'Video' : s.source === 'demo' ? 'Demo' : 'Live'} onOpen={() => navigate(`/results/${s.id}`)} openLabel="Open latest report" />
    <span className="x-caption x-home-exercise">{exerciseById(s.report.exerciseId)?.name ?? s.report.exerciseId}</span>
    {m ? <Stat value={fmt(m.value, m.unit === 'reps' ? 0 : 1)} unit={m.unit} /> : <Stat value={fmt(s.report.formScore)} unit="form score" />}
    <span className="x-caption">{shortDate(new Date(s.report.startedAt))} · Form {s.report.formScore}/100 · {evidence.level === 'strong' ? 'Strong' : 'Limited'} evidence</span>
    {focus && <span className="x-caption">Next: {focus}</span>}
    {ex && <RouteAction className="x-btn small ghost x-home-push" to={`/exercise/${ex.id}`}>Retest</RouteAction>}
  </Card>;
}

function ProgressCard({ sessions }: { sessions: SavedSession[] }) {
  const navigate = useNavigate();
  const pts: Point[] = daysBack(14).map((d) => ({ date: d, value: sessions.filter((s) => isoDay(new Date(s.report.startedAt)) === isoDay(d)).length }));
  const week = pts.slice(-7).reduce((a, p) => a + p.value, 0);
  return <Card className="x-home-progress">
    <CardHead title="Progress" onOpen={() => navigate('/progress')} openLabel="Open Progress" />
    <Stat value={week} unit={week === 1 ? 'session' : 'sessions'} />
    <span className="x-caption">This week</span>
    {pts.some((p) => p.value > 0)
      ? <MiniChart points={pts} kind="bars" label="Assessment sessions per day" />
      : <p className="x-empty x-home-grow">Each session you record adds a bar here, day by day.</p>}
  </Card>;
}

function Demo() {
  const ex = EXERCISES[Math.floor(dayStart().getTime() / 864e5) % EXERCISES.length]!;
  return <Card className="x-home-demo">
    <CardHead title="Demo of the day" />
    <div className="x-home-stage"><Athlete def={ex} /></div>
    <div className="x-home-demo-foot"><b title={ex.name}>{ex.name}</b><RouteAction className="x-btn small" to={`/exercise/${ex.id}`}>Try it</RouteAction></div>
  </Card>;
}
