import { DotNumber } from '../x/Dots';
import { ConfirmAction, Action, RouteAction } from '../Controls';
import { t } from './language';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { assessEvidence, exerciseById, isAssessedReport, jumpTimingErrorCm, summarizeReport, uploadCutoffHz, standardReps, mentalReport, readiness, summarizeFuture, type MetricProjection, type ReadinessInput, type SessionReport } from '@fitzen/engines';
import { deleteSession, getHistory, getProfile, getSession, isComparableSession, isEligibleSession, isSessionPersistent, measureOf, normOf, saveReadiness, saveSession, syncHistory, toAthlete, type SavedSession } from './store';
import { storageOwner } from '../lib/supabase';
import { IconAlert, IconBack, IconCheck, IconFolder, IconShare, IconSparkle, IconStop } from './icons';
import { openAssistant } from './openAssistant';
import { download } from './download';
import { ReferenceCheck } from './Validation';
import { BATTERY } from './battery';
import './results.css';
import Review from './Review';

const CHECKIN_KEY = 'fitzen-checkin-asked';
const checkinAsked = () => { try { return localStorage.getItem(CHECKIN_KEY) === '1'; } catch { return true; } };
const markCheckinAsked = () => { try { localStorage.setItem(CHECKIN_KEY, '1'); } catch { /* private mode: asks again next time */ } };
const ORD = new Intl.PluralRules('en', { type: 'ordinal' });
const ord = (x: number) => { const n = Math.round(x); return `${n}${({ one: 'st', two: 'nd', few: 'rd' } as Record<string, string>)[ORD.select(n)] ?? 'th'}`; };
const f = (x: number | undefined, d = 1) => (x === undefined || !Number.isFinite(x) ? '—' : x.toFixed(d));
const Z = { good: 'var(--good)', ok: 'var(--ok)', bad: 'var(--bad)' };

function AngleChart({ r }: { r: SessionReport }) {
  const s = r.series;
  if (s.length < 2) return <p className="faint">{t("Not enough tracked frames to chart.")}</p>;
  const W = 640, H = 200, pad = 28;
  const ex = exerciseById(r.exerciseId);
  const drv = ex?.reps?.driver ?? ex?.checks[0]?.angle;
  const band = ex?.checks.find((c) => c.angle === drv && (c.when === 'bottom' || c.when === 'hold' || c.when === 'release'))?.good;
  const vs = s.map((p) => p.v);
  const lo = Math.min(...vs, band?.[0] ?? Infinity) - 5, hi = Math.max(...vs, band?.[1] ?? -Infinity) + 5;
  const t1 = s[s.length - 1]!.t, t0 = s[0]!.t;
  const X = (t: number) => pad + ((t - t0) / (t1 - t0 || 1)) * (W - pad - 8);
  const Y = (v: number) => 8 + (1 - (v - lo) / (hi - lo || 1)) * (H - pad - 8);
  const d = s.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`).join('');
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("Angle over time")}>
      <defs><linearGradient id="lg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--accent-2)" stopOpacity=".35" /><stop offset="1" stopColor="var(--accent-2)" stopOpacity="0" /></linearGradient></defs>
      {band && <rect x={pad} width={W - pad - 8} y={Y(band[1])} height={Math.max(2, Y(band[0]) - Y(band[1]))} fill="var(--good)" opacity=".13" />}
      {[lo, (lo + hi) / 2, hi].map((v) => <text key={v} x={2} y={Y(v) + 3}>{Math.round(v)}°</text>)}
      <path d={`${d}L${X(t1)},${H - pad}L${X(t0)},${H - pad}Z`} fill="url(#lg)" />
      <path d={d} fill="none" stroke="var(--accent-2)" strokeWidth="2.2" strokeLinejoin="round" />
      {r.reps?.list.map((rep) => <circle key={rep.index} cx={X(rep.endMs / 1000 - (rep.concentricMs / 1000))} cy={Y(rep.extreme)} r="4.5" fill={rep.valid ? 'var(--good)' : 'var(--bad)'} />)}
      <text x={pad} y={H - 8}>0 s</text><text x={W - 40} y={H - 8}>{t1.toFixed(0)} s</text>
    </svg>
  );
}

function RepChart({ r }: { r: SessionReport }) {
  const reps = r.reps?.list ?? [];
  if (!reps.length) return null;
  const W = 640, H = 170, bw = Math.min(46, (W - 40) / reps.length - 6);
  const max = Math.max(...reps.map((x) => x.durationMs)) || 1;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("Rep tempo")}>
      {reps.map((x, i) => {
        const X = 20 + i * (bw + 6), hE = (x.eccentricMs / max) * (H - 40), hC = (x.concentricMs / max) * (H - 40);
        return (
          <g key={x.index}>
            <rect x={X} y={H - 22 - hE - hC} width={bw} height={hC} rx="5" fill={x.valid ? 'var(--good)' : 'var(--bad)'} opacity=".9" />
            <rect x={X} y={H - 22 - hE} width={bw} height={hE} rx="5" fill={x.valid ? 'var(--good)' : 'var(--bad)'} opacity=".45" />
            <text x={X + bw / 2} y={H - 8} textAnchor="middle">{x.index}</text>
          </g>
        );
      })}
    </svg>
  );
}

// Integrity 'fail' / forensic 'strong' → red, 'warn' → amber, 'info' → neutral. Every item is a reason to look, not proof.
const LEVEL = { info: 'info', warn: 'warn', fail: 'bad', strong: 'bad' } as const;
const evidenceText = (e: Record<string, number>) =>
  Object.entries(e).map(([k, v]) => `${k} ${Number.isInteger(v) ? v : v.toFixed(3)}`).join(' · ');

/** Integrity verdict warn/fail, or any strong forensic flag (e.g. C2PA says AI-generated), earns the top banner. */
function needsBanner(s: SavedSession): 'warn' | 'bad' | null {
  if (s.integrity?.verdict === 'fail' || s.forensics?.flags.some((x) => x.severity === 'strong')) return 'bad';
  return s.integrity?.verdict === 'warn' ? 'warn' : null;
}

function Authenticity({ s }: { s: SavedSession }) {
  if (s.source === 'camera') return <div className="insight good"><div className="ic"><IconCheck /></div><div><b>{t("Recorded live on this device")}</b><p>{t("Frames came straight from this device's camera during the session, so no upload checks apply.")}</p></div></div>;
  if (s.source !== 'video') return null;
  const { integrity: ig, forensics: fx } = s;
  if (!ig && !fx) return <div className="insight info"><div className="ic"><IconAlert /></div><div><b>{t("No authenticity report")}</b><p>{t("This clip was analysed before authenticity checks were added.")}</p></div></div>;
  const md = fx?.metadata;
  const aiC2pa = fx?.flags.some((x) => x.code === 'c2pa-ai-generated');
  const flags = [
    ...(ig?.flags ?? []).map((x) => ({ ...x, src: 'Motion physics', ev: evidenceText(x.evidence) })),
    ...(fx?.flags ?? []).map((x) => ({ ...x, src: 'File metadata', ev: x.evidence })),
  ];
  return (
    <section className="lg-glass fit-panel panel">
      {ig && (
        <div className="row between" style={{ marginBottom: 10 }}>
          <b>{t("Motion plausibility")}</b>
          <span className="tag" style={{ color: ig.verdict === 'ok' ? 'var(--good)' : ig.verdict === 'warn' ? 'var(--ok)' : 'var(--bad)' }}>
            {ig.verdict === 'ok' ? 'No concerns found' : ig.verdict === 'warn' ? 'Worth a look' : 'Strong concerns'} · {ig.score}/100
          </span>
        </div>
      )}
      <div className="kv" style={{ marginBottom: 12 }}>
        <div><span>{t("Frame rate")}</span><b className="num">{md?.nominalFps ? `${f(md.nominalFps, 2)} fps` : '—'}</b><small>{md?.vfr ? 'variable frame rate' : md?.nominalFps ? 'constant' : 'not in container'}{ig?.metrics.fps ? ` · analysed ${f(ig.metrics.fps, 1)} fps` : ''}</small></div>
        <div><span>{t("Encoder")}</span><b style={{ fontSize: '.9rem' }}>{md?.encoderStrings.length ? md.encoderStrings.slice(0, 3).join(', ') : 'none written'}</b><small>{fx?.format.toUpperCase() ?? '—'}{md?.majorBrand ? ` · brand ${md.majorBrand}` : ''}</small></div>
        <div><span>C2PA content credentials</span><b>{!md ? '—' : aiC2pa ? 'Says AI-generated' : md.c2pa ? 'Present' : 'None'}</b><small>{md?.c2pa ? 'signature not verified here' : 'most phone clips have none'}</small></div>
        <div><span>{t("Created")}</span><b className="num" style={{ fontSize: '.9rem' }}>{md?.creationTime ? new Date(md.creationTime).toLocaleString() : '—'}</b><small>{t("container claim, easily edited")}</small></div>
      </div>
      <div className="list">
        {flags.length ? flags.map((x, k) => (
          <div key={k} className={`insight ${LEVEL[x.severity]}`}>
            <div className="ic">{x.severity === 'info' ? <IconCheck /> : x.severity === 'warn' ? <IconAlert /> : <IconStop />}</div>
            <div><b>{x.message}</b><p className="faint" style={{ fontSize: '.8rem' }}>{x.src} · {x.code}{x.ev ? ` · ${x.ev}` : ''}</p></div>
          </div>
        )) : <div className="insight good"><div className="ic"><IconCheck /></div><div><b>{t("No flags raised")}</b><p>{t("Nothing unusual in the motion physics or file metadata.")}</p></div></div>}
      </div>
      <p className="faint" style={{ fontSize: '.78rem', marginTop: 12, lineHeight: 1.5 }}>
        These are warnings, not verdicts. Metadata can be stripped or forged, and tracking glitches, camera movement or
        re-encoding by a messaging app can trip the motion checks on a genuine clip. A coach should review flagged clips.
      </p>
    </section>
  );
}

const HOOPER: Array<[keyof ReadinessInput, string, string, string]> = [
  ['sleepQuality', 'How did you sleep last night?', 'Very well', 'Very badly'],
  ['stress', 'How stressed do you feel?', 'Not at all', 'Very'],
  ['fatigue', 'How tired is your body?', 'Fresh', 'Exhausted'],
  ['soreness', 'How sore are your muscles?', 'Not sore', 'Very sore'],
];
const MOODS = ['Low', 'Meh', 'Okay', 'Good', 'Great'];

/** Hooper & Mackinnon (1995) four items, 1–7, plus a 1–5 mood. Skippable. */
function CheckIn({ onDone }: { onDone: (r: ReadinessInput | null) => void }) {
  const [v, setV] = useState<Partial<ReadinessInput>>({});
  const done = HOOPER.every(([k]) => v[k]) && v.mood;
  const pick = (k: keyof ReadinessInput, n: number, big?: boolean) => (
    <Action key={n} className={`chip ${v[k] === n ? 'on' : ''}`} style={{ minHeight: 48, justifyContent: 'center', padding: big ? '0 6px' : 0 }} onClick={() => setV({ ...v, [k]: n })} aria-pressed={v[k] === n}>{big ? MOODS[n - 1] : n}</Action>
  );
  return createPortal(<>
    <div className="scrim" onClick={() => onDone(null)} />
    <div className="sheet glass" role="dialog" aria-modal="true" aria-label={t("How do you feel?")}>
      <h2 style={{ margin: '8px 0 2px', fontSize: '1.4rem' }}>{t("Quick check-in")}</h2>
      <p className="muted" style={{ marginTop: 0, fontSize: '.88rem' }}>{t("Five taps. Helps Fitzen read your result and plan recovery.")}</p>
      {HOOPER.map(([k, q, lo, hi]) => (
        <div key={k} style={{ margin: '14px 0' }}>
          <b style={{ fontSize: '.95rem' }}>{q}</b>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6, marginTop: 8 }}>{[1, 2, 3, 4, 5, 6, 7].map((n) => pick(k, n))}</div>
          <div className="row between faint" style={{ fontSize: '.74rem', marginTop: 4 }}><span>1 · {lo}</span><span>{hi} · 7</span></div>
        </div>
      ))}
      <b style={{ fontSize: '.95rem' }}>{t("Your mood right now")}</b>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6, marginTop: 8 }}>{[1, 2, 3, 4, 5].map((n) => pick('mood', n, true))}</div>
      <div className="row" style={{ gap: 10, marginTop: 18 }}>
        <Action className="btn primary press" disabled={!done} onClick={() => onDone(v as ReadinessInput)}>{t("Save")}</Action>
        <Action className="btn press" onClick={() => onDone(null)}>{t("Skip")}</Action>
      </div>
    </div>
  </>, document.body);
}

/** Two scenario bands (current habits vs following the plan) from week 0 to the last projected week. */
export function GrowthChart({ m }: { m: MetricProjection }) {
  const W = 640, H = 200, pad = 34;
  const pts = [{ week: 0, current: { low: m.baseline, high: m.baseline }, plan: { low: m.baseline, high: m.baseline } }, ...m.points];
  const all = pts.flatMap((p) => [p.current.low, p.current.high, p.plan.low, p.plan.high]);
  const lo = Math.min(...all) - 1, hi = Math.max(...all) + 1, wMax = pts[pts.length - 1]!.week || 1;
  const X = (w: number) => pad + (w / wMax) * (W - pad - 12);
  const Y = (v: number) => 10 + (1 - (v - lo) / (hi - lo || 1)) * (H - pad - 10);
  const band = (k: 'current' | 'plan') => `M${pts.map((p) => `${X(p.week)},${Y(p[k].high)}`).join('L')}L${[...pts].reverse().map((p) => `${X(p.week)},${Y(p[k].low)}`).join('L')}Z`;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("Projected jump height ranges")}>
      <path d={band('plan')} fill="var(--good)" opacity=".28" stroke="var(--good)" strokeWidth="1.5" />
      <path d={band('current')} fill="var(--accent-2)" opacity=".3" stroke="var(--accent-2)" strokeWidth="1.5" />
      {[lo + 1, (lo + hi) / 2, hi - 1].map((v) => <text key={v} x={2} y={Y(v) + 3}>{Math.round(v)}</text>)}
      {pts.map((p) => <text key={p.week} x={X(p.week)} y={H - 8} textAnchor="middle">{p.week ? `${p.week} wk` : 'now'}</text>)}
    </svg>
  );
}

function Future({ s, onCheckIn }: { s: SavedSession; onCheckIn: () => void }) {
  const a = toAthlete(getProfile());
  const r = s.report;
  const hist = getHistory().filter(isEligibleSession).map((x) => x.report).reverse();
  const ready = s.readiness ? readiness(s.readiness) : null;
  const mind = mentalReport(r, ready, hist);
  const m = measureOf(r), norm = normOf(r, a);
  const fut = a ? summarizeFuture(a, r, hist, ready) : null;
  const who = a ? `${a.sex === 'male' ? 'boys' : 'girls'} aged ${a.ageYears}` : '';
  return (<>
    <h2 className="section-title">{t("Mind & performance")}</h2>
    <section className="lg-glass fit-panel panel">
      {ready && <div className="row between" style={{ marginBottom: 8 }}><b>{t("Readiness")}</b><span className="tag">{ready.level} · Hooper {ready.hooper}/28</span></div>}
      <p style={{ marginTop: 0 }}>{mind.summary}</p>
      {mind.signals.map((x) => <p key={x} className="muted" style={{ margin: '4px 0', fontSize: '.9rem' }}>• {x}</p>)}
      <div className="list" style={{ marginTop: 10 }}>{mind.tips.map((t) => <div key={t} className="insight info"><div className="ic"><IconCheck /></div><div><p style={{ margin: 0 }}>{t}</p></div></div>)}</div>
      {mind.safety && <div className="insight warn" role="alert" style={{ marginTop: 10 }}><div className="ic"><IconAlert /></div><div><b>{t("You are not alone")}</b><p>{mind.safety}</p></div></div>}
      {!s.readiness && <Action className="btn glass press no-print" style={{ marginTop: 12 }} onClick={onCheckIn}>{t("Add how you felt")}</Action>}
      <p className="faint" style={{ fontSize: '.76rem', marginBottom: 0 }}>{t("Readiness uses the Hooper index (Hooper & Mackinnon 1995); the level cut-offs are a Fitzen convention. A training tool, not a mental-health assessment.")}</p>
    </section>

    <h2 className="section-title">{t("Where you stand")}</h2>
    <section className="lg-glass fit-panel panel">
      {!a ? <p className="muted" style={{ margin: 0 }}>{t("Add age, sex, height and weight in")} <Link to="/profile">{t("Profile")}</Link> {t("to compare with published norms.")}</p>
        : norm ? (<>
          <div className="row between"><b>{m ? `${f(m.value, m.unit === 'reps' ? 0 : 1)} ${m.unit}` : ''}</b><span className="tag" style={{ color: 'var(--accent)' }}>{norm.band}</span></div>
          {norm.percentile !== null && <div className="bar" style={{ marginTop: 10 }}><i style={{ width: `${norm.percentile}%`, background: 'var(--accent)' }} /></div>}
          <p style={{ marginBottom: 4 }}>{norm.percentile !== null ? `About the ${ord(norm.percentile)} percentile` : `Band: ${norm.band}`} vs {who} — {norm.reference}{norm.n ? `, n = ${norm.n}` : ''}.</p>
          {norm.note && <p className="faint" style={{ fontSize: '.8rem', margin: 0 }}>{norm.note}</p>}
          <p className="faint" style={{ fontSize: '.76rem', marginBottom: 0 }}>{t("A comparison with a published reference sample, not a ranking of real Fitzen users. Band names are Fitzen quintiles. Indian (Khelo India / Fit India) tables are not built in yet.")}</p>
        </>) : <p className="muted" style={{ margin: 0 }}>{t("No compatible norm for this protocol and age. Jump norms apply only to hands-on-hips CMJ aged 13–21; push-up norms require the reference technique. Indian Khelo India / Fit India tables are not built in yet.")}</p>}
    </section>

    <h2 className="section-title">{t("Your future")} <small>{t("estimates")}</small></h2>
    {!fut ? <section className="lg-glass fit-panel panel"><p className="muted" style={{ margin: 0 }}>{t("Complete your")} <Link to="/profile">{t("Profile")}</Link> {t("to get a personal plan and projection.")}</p></section> : (<>
      {fut.projection.metrics.map((pm) => (
        <section key={pm.exerciseId} className="lg-glass fit-panel panel" style={{ marginBottom: 10 }}>
          <div className="row between"><b>{t("Jump height (cm), estimated range")}</b>
            <div className="zone-legend"><span><i style={{ background: 'var(--accent-2)' }} />{t("Current habits")}</span><span><i style={{ background: 'var(--good)' }} />{t("Follow the plan")}</span></div></div>
          <GrowthChart m={pm} />
          <p className="faint" style={{ fontSize: '.76rem', margin: 0 }}>{pm.basis}.</p>
        </section>
      ))}
      <div className="list">
        {fut.actions.map((x) => <div key={x.title} className={`insight ${x.priority >= 80 ? 'bad' : x.priority >= 60 ? 'warn' : 'info'}`}><div className="ic"><IconCheck /></div><div><b>{x.title} <span className="tag">{x.area}</span></b><p>{x.detail}</p></div></div>)}
      </div>
      {fut.futureScope.length > 0 && <section className="lg-glass fit-panel panel" style={{ marginTop: 10 }}><b>{t("Future scope")}</b>{fut.futureScope.map((x) => <p key={x} style={{ margin: '6px 0', fontSize: '.92rem' }}>{x}</p>)}</section>}
      <details className="faint" style={{ fontSize: '.78rem', marginTop: 10 }}><summary>{t("How this is estimated")}</summary><ul>{[...fut.projection.drivers, ...fut.projection.assumptions].map((x) => <li key={x}>{x}</li>)}</ul></details>
      <p className="faint" style={{ fontSize: '.78rem' }}>{fut.disclaimer}</p>
    </>)}
  </>);
}

/** Compare only earlier eligible attempts of the same exercise, metric, unit and recorded protocol. */
function PreviousPerformance({ session }: { session: SavedSession }) {
  const measured = (report: SessionReport) => {
    const metric = measureOf(report);
    if (metric?.metric !== 'reps') return metric;
    const value = standardReps(report);
    return value === null ? null : { ...metric, value };
  };
  const metric = measured(session.report);
  const prior = isComparableSession(session) && metric ? getHistory()
    .filter(s => s.id !== session.id && isComparableSession(s) && s.report.exerciseId === session.report.exerciseId &&
      Date.parse(s.report.startedAt) < Date.parse(session.report.startedAt) &&
      !!session.report.validity?.protocolId && s.report.validity?.protocolId === session.report.validity.protocolId && s.report.validity.modelVersion === session.report.validity.modelVersion)
    .sort((a, b) => Date.parse(b.report.startedAt) - Date.parse(a.report.startedAt))
    .find(s => { const m = measured(s.report); return m?.metric === metric.metric && m.unit === metric.unit; }) : undefined;
  const before = prior ? measured(prior.report) : null;
  const delta = metric && before ? metric.value - before.value : null;
  const formatted = (v: number) => v.toLocaleString(undefined, { maximumFractionDigits: metric?.unit === 'reps' ? 0 : 1 });
  return <section className="lg-glass fit-panel panel result-comparison">
    <div><h2>{t('Since your last assessment')}</h2>
      {delta !== null && prior ? <><p><strong>{delta > 0 ? '+' : ''}{formatted(delta)} {metric!.unit}</strong> {t('compared with')} <Link to={`/results/${prior.id}`}>{new Date(prior.report.startedAt).toLocaleDateString()}</Link></p><small className="muted">{t('Same exercise, recorded protocol and engine version. Reps use standard depth targets. Conditions and effort may differ; review both reports for context.')}</small></> : <p className="muted">{t(isEligibleSession(session) ? 'A previous eligible result with the same recorded protocol will appear here when available.' : 'Demo, flagged and incomplete attempts stay in history and are excluded from performance comparisons.')}</p>}
    </div><RouteAction className="btn" to={`/history?exercise=${encodeURIComponent(session.report.exerciseId)}`}>{t('Exercise history')}</RouteAction>
  </section>;
}

export default function Results() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const loc = useLocation();
  const [, bump] = useState(0);
  // The rest-and-sleep check-in is offered once, after the first ever session; later it is opened from the outlook card.
  const [asking, setAsking] = useState(() => Boolean((loc.state as { checkin?: boolean } | null)?.checkin) && !checkinAsked());
  const [sync, setSync] = useState<'idle' | 'busy' | 'pending'>('idle');
  const saved = getSession(id);
  if (!saved) return <main className="page"><div className="empty"><div className="big"><IconFolder /></div>{t("Session not found.")}<br /><br /><RouteAction className="btn" to="/app">{t("Back to training")}</RouteAction></div></main>;
  const r = saved.report;
  const banner = needsBanner(saved);
  const assessed = isAssessedReport(r);
  const persistent = isSessionPersistent(id);
  const ex = exerciseById(r.exerciseId);
  const rp = r.reps;

  const exportJson = () => download(`fitzen-${r.exerciseId}-${r.startedAt.slice(0, 10)}.json`, JSON.stringify(saved, null, 2), 'application/json');

  const evidence = assessEvidence(ex, r, saved.view);
  const summary = summarizeReport(ex, r, evidence);
  const bestJump = Math.max(0, ...(r.events ?? []).map((e) => e.jumpHeightCm ?? 0));
  // The one number this attempt was about, in its own unit.
  const result = !assessed ? { value: '—', unit: 'not scored' } : rp ? { value: String(rp.valid), unit: `of ${rp.count} reps to standard` } : r.hold ? { value: f(r.hold.bestSec), unit: `s best hold · goal ${r.hold.targetSec} s` }
    : bestJump > 0 ? { value: f(bestJump), unit: 'cm best jump' } : { value: String(r.events?.length ?? 0), unit: 'attempts measured' };
  const noise = Object.values(r.angles).map((a) => a.noise);
  const precision = noise.length ? noise.reduce((a, b) => a + b, 0) / noise.length : NaN;

  return (
    <main className="page">
      <div className="row between no-print">
        <Action className="btn glass press" onClick={() => nav('/app')}><IconBack /> {t("Train")}</Action>
        <div className="row">
          <Action className="btn glass press" onClick={() => window.print()}>{t('Print report')}</Action>
          <Action className="btn icon glass press" onClick={exportJson} aria-label={t("Export JSON")}><IconShare /></Action>
        </div>
      </div>

      {!persistent && <div className="insight warn" role="alert" style={{ marginTop: 14 }}><div><b>{t("This report is only held in this tab")}</b><p>{t("Device storage is unavailable. Export JSON or print before closing. Free storage, then retry saving.")}</p><Action className="btn" onClick={() => { saveSession(saved); bump((n) => n + 1); }}>{t("Retry save")}</Action></div></div>}
      {persistent && saved.source !== 'demo' && !saved.backedUp && storageOwner() !== 'guest' && <div className="insight info no-print" role="status" style={{ marginTop: 14 }}><div><b>{t('Not backed up to your account yet')}</b>
        <p>{t(sync === 'pending' ? 'Still waiting: check your connection. It also retries automatically when you are back online.' : 'It uploads automatically when you are online. This report is safe on this device meanwhile.')}</p>
        <Action className="btn" disabled={sync === 'busy'} onClick={() => { setSync('busy'); void syncHistory().then((r) => setSync(r.pending ? 'pending' : 'idle'), () => setSync('pending')).finally(() => bump((n) => n + 1)); }}>{t(sync === 'busy' ? 'Backing up…' : 'Retry backup')}</Action></div></div>}
      {saved.source === 'demo' && <p>{t("Demonstration only. This synthetic session does not count toward real progress.")}</p>}
      {banner && (
        <div className={`insight ${banner}`} role="alert" style={{ marginTop: 14 }}>
          <div className="ic">{banner === 'bad' ? <IconStop /> : <IconAlert />}</div>
          <div><b>{banner === 'bad' ? 'This clip needs checking before the results are trusted' : 'Some checks on this clip look unusual'}</b>
            <p>{t("See Authenticity below for each reason. These are warnings, not proof the clip was altered.")}</p></div>
        </div>
      )}

      <section className={`glass rx-hero ev-${evidence.level}`}>
        <div className="rx-hero-main">
          <div className="rx-meta">{new Date(r.startedAt).toLocaleString()} · {t(saved.source === 'demo' ? 'Demo athlete' : saved.source === 'video' ? 'Video analysis' : 'Live camera')}</div>
          <h1>{r.name}</h1>
          <div className="rx-result"><b className="num">{result.value}</b><span>{t(result.unit)}</span></div>
          <p className="rx-verdict">{t(summary.verdict)}</p>
        </div>
        <div className="rx-hero-side">
          <div className="rx-score" aria-label={t('Form score')}>
            <b className="num"><DotNumber value={assessed ? r.formScore : '—'} height={84} /></b><small>{t('form score / 100')}</small>
            <div className="rx-meter" aria-hidden><i style={{ width: `${assessed ? r.formScore : 0}%`, background: !assessed ? 'transparent' : r.formScore >= 85 ? Z.good : r.formScore >= 65 ? Z.ok : Z.bad }} /></div>
          </div>
          <a href="#evidence" className={`rx-badge ev-${evidence.level}`}>{evidence.level === 'strong' ? <IconCheck /> : <IconAlert />}{t(evidence.level === 'strong' ? 'Strong evidence' : evidence.level === 'limited' ? 'Limited evidence' : 'Not enough evidence')}</a>
        </div>
      </section>

      <div className="rx-cards">
        <section className="lg-glass fit-panel panel rx-card good">
          <h2>{t('What went well')}</h2>
          {summary.strengths.length ? <ul>{summary.strengths.map((x) => <li key={x}>{t(x)}</li>)}</ul> : <p className="muted">{t(assessed ? 'Nothing stood out as a clear strength yet. Fix the focus point first.' : 'No scored movement to judge.')}</p>}
        </section>
        <section className="lg-glass fit-panel panel rx-card focus">
          <h2>{t('Fix this next')}</h2>
          {summary.focus ? <><b>{t(summary.focus.title)}</b><p>{t(summary.focus.detail)}</p></> : <p className="muted">{t('No measured fault needs fixing. Keep this quality as you progress.')}</p>}
        </section>
        <section className="lg-glass fit-panel panel rx-card next">
          <h2>{t('Your next step')}</h2>
          <p>{t(summary.next)}</p>
          {ex && <RouteAction className="btn primary press no-print" to={`/train/${ex.id}?src=${saved.source === 'demo' ? 'demo' : 'camera'}`}>{t(evidence.level === 'strong' ? 'Go again' : 'Retake')}</RouteAction>}
        </section>
      </div>

      <section className="lg-glass fit-panel panel rx-evidence" id="evidence">
        <div className="row between"><h2>{t('Can you trust this result?')}</h2><span className={`rx-badge ev-${evidence.level}`}>{t(evidence.level === 'strong' ? 'Strong evidence' : evidence.level === 'limited' ? 'Limited evidence' : 'Not enough evidence')}</span></div>
        <p className="muted">{t(evidence.level === 'strong' ? 'The camera saw the movement clearly enough to measure it.' : evidence.level === 'limited' ? 'The result is usable but approximate. The items marked below reduced measurement quality; they do not lower your score.' : 'There was not enough clean movement to score. This is a capture problem, not a poor performance.')} {t(summary.measured)}</p>
        <ul className="rx-factors">
          {evidence.factors.map((x) => <li key={x.id} className={x.status}><i aria-hidden /><span>{t(x.label)}<span className="sr-only">: {t(x.status === 'good' ? 'fine' : x.status === 'warn' ? 'reduced' : 'poor')}</span></span><b className="num">{x.value}</b>{x.advice && <p>{t(x.advice)}</p>}</li>)}
        </ul>
        <small className="faint">{t(evidence.comparable ? 'Eligible for comparison with other attempts recorded under the same protocol.' : 'Not compared with other attempts: capture quality was too low for a fair comparison.')}</small>
      </section>

      <PreviousPerformance session={saved} />

      {saved.pulse && <section className="lg-glass fit-panel panel"><h2>Workout heart rate</h2>
        <b>{saved.pulse.average} bpm average · {saved.pulse.peak} bpm peak</b>
        <p>{saved.pulse.count} sensor readings during active movement. {saved.pulse.exceeded && 'Your personal reminder level was reached.'} Missing readings are excluded.</p></section>}
      <Review session={saved} />
      <p className="no-print" style={{ margin: '10px 0 0' }}><Action className="x-text-button" onClick={() => openAssistant({ kind: 'result', sessionId: id })}>{t('Open the offline guide for this session')}</Action></p>

      <p className="faint">{t("Single-camera screening estimates, not clinical measurements or athlete-selection evidence.")}</p>
      <section className="lg-glass fit-panel panel" style={{ marginTop: 14 }}>
        <b>{t('Assessment quality')}</b>
        <p>Protocol: {r.validity?.protocolId ?? 'Legacy report: protocol not recorded'}</p>
        <p>Tracking: {r.trackedPct.toFixed(1)}% · attempted frames: {r.validity?.attemptedFrames ?? r.frames} · longest gap: {r.validity ? `${Math.round(r.validity.longestGapMs)} ms` : 'not recorded'}</p>
        <p className="faint">{r.validity?.modelVersion ?? 'Legacy report: engine version not recorded'} · {saved.source === 'demo' ? 'Synthetic demonstration' : 'Self-reported capture; not independently verified'}</p>
        <RouteAction to="/validation" className="btn">{t("Coach validation and CSV export")}</RouteAction>
      </section>
      <ReferenceCheck sessionId={id} />
      {saved.batteryRun && <section className="lg-glass fit-panel panel" style={{ marginTop: 14 }}>
        <b>{t('Guided assessment')}</b><p>{t("Rest before the next test. Each test keeps its own protocol and quality record.")}</p>
        <RouteAction className="btn primary" to={`/guided?run=${encodeURIComponent(saved.batteryRun)}&step=${isEligibleSession(saved) ? Math.min(BATTERY.length - 1, BATTERY.indexOf(r.exerciseId) + 1) : Math.max(0, BATTERY.indexOf(r.exerciseId))}`}>{isEligibleSession(saved) ? 'Review battery / next test' : 'Repeat this test with better evidence'}</RouteAction>
      </section>}
      <h2 className="section-title">{t('Measurements')}</h2>
      <div className="kv">
        <div><span>{t("Duration")}</span><b className="num">{f(r.durationSec)} s</b></div>
        {rp && (<>
          <div><span>{t("Reps")}</span><b className="num">{rp.count}</b><small>{rp.valid} correct · {rp.partial} partial{rp.rejected ? ` · ${rp.rejected} rejected` : ''}{rp.mismatched?.length ? ` · ${rp.mismatched.length} wrong exercise` : ''}</small></div>
          {ex?.reps && <div><span>{t("Depth target")}</span><b className="num">{ex.reps.start === 'high' ? '≤' : '≥'} {rp.target}°</b><small>{rp.target !== ex.reps.target ? `personal · standard ${ex.reps.target}° · ${standardReps(r)} reps meet it` : 'standard range'}</small></div>}
          <div><span>{t("Cadence")}</span><b className="num">{f(rp.perMin)}/min</b><small>{f(rp.perSec, 2)} reps/s</small></div>
          <div><span>{t("Tempo")}</span><b className="num">{f(rp.avgEccentricSec)}–{f(rp.avgConcentricSec)}</b><small>{t("eccentric–concentric s")}</small></div>
          <div><span>{t("Time under tension")}</span><b className="num">{f(rp.tutSec)} s</b></div>
          <div><span>{t("Range of motion")}</span><b className="num">{f(rp.romMean, 0)}°</b><small>± {f(rp.romSd)}° SD</small></div>
          <div><span>{t("Consistency")}</span><b className="num">{f(rp.consistencyCv, 0)}%</b><small>{t("ROM coefficient of variation")}</small></div>
          <div><span>{t("Fatigue")}</span><b className="num">{rp.fatigueSlopePct > 0 ? '+' : ''}{f(rp.fatigueSlopePct, 0)}%</b><small>{t("rep duration drift")}</small></div>
        </>)}
        {r.hold && (<>
          <div><span>{t("Best hold")}</span><b className="num">{f(r.hold.bestSec)} s</b><small>{t('goal {n} s', { n: r.hold.targetSec })}</small></div>
          <div><span>{t("Total in position")}</span><b className="num">{f(r.hold.totalSec)} s</b></div>
        </>)}
        {r.events?.map((e) => (
          <div key={e.index}><span>{t('Attempt {n}', { n: e.index })}</span>
            <b className="num">{e.jumpHeightCm !== undefined ? `${f(e.jumpHeightCm)} cm` : e.releaseAngle !== undefined ? `${f(e.releaseAngle, 0)}°` : `${Math.round(e.score * 100)}%`}</b>
            <small>{e.flightMs !== undefined ? `flight ${Math.round(e.flightMs)} ms${e.jumpHeightCm !== undefined && r.fps > 0 ? ` · ±${f(jumpTimingErrorCm(e.flightMs, r.fps))} cm at ${Math.round(r.fps)} fps` : ''}` : e.peakSpeed !== undefined ? `peak ${f(e.peakSpeed)} body-h/s` : ''}{e.releaseAngle !== undefined && e.jumpHeightCm !== undefined ? ` · take-off ${f(e.releaseAngle, 0)}°` : ''}</small>
          </div>
        ))}
        <div><span>{t("Angle precision")}</span><b className="num">±{f(precision)}°</b><small>{t("frame noise (1 SD)")}</small></div>
        <div><span>{t("Tracking")}</span><b className="num">{f(r.trackedPct, 0)}%</b><small>{f(r.fps, 0)} fps · {r.frames} frames</small></div>
        {r.kcal !== null && <div><span>{t("Energy")}</span><b className="num">{f(r.kcal)} kcal</b><small>MET {ex?.met}</small></div>}
      </div>

      <h2 className="section-title">{t("All coaching notes")}</h2>
      <div className="list">
        {r.insights.length ? r.insights.map((i, k) => (
          <div key={k} className={`insight ${i.level}`}>
            <div className="ic">{i.level === 'good' ? <IconCheck /> : i.level === 'warn' ? <IconAlert /> : <IconStop />}</div>
            <div><b>{i.title}</b><p>{i.detail}</p></div>
          </div>
        )) : <div className="insight good"><div className="ic"><IconCheck /></div><div><b>{t("Nothing to fix")}</b><p>{t("All measured joints stayed in range.")}</p></div></div>}
      </div>

      {isEligibleSession(saved) && <Future s={saved} onCheckIn={() => setAsking(true)} />}
      {asking && isEligibleSession(saved) && !saved.readiness && <CheckIn onDone={(v) => { if (v) saveReadiness(id, v); markCheckinAsked(); setAsking(false); nav('.', { replace: true, state: null }); bump((n) => n + 1); }} />}

      <div className="two-col" style={{ marginTop: 14 }}>
        <section className="lg-glass fit-panel panel">
          <div className="row between"><b>{t('{label} over time', { label: rp?.driverLabel ?? t('Angle') })}</b><span className="faint" style={{ fontSize: '.78rem' }}>{t('green band = target')}</span></div>
          <AngleChart r={r} />
        </section>
        {rp && rp.count > 0 && (
          <section className="lg-glass fit-panel panel">
            <div className="row between"><b>{t("Rep tempo")}</b><span className="faint" style={{ fontSize: '.78rem' }}>light = lowering · solid = lifting</span></div>
            <RepChart r={r} />
          </section>
        )}
      </div>

      <details className="rx-more">
      <summary>{t('Detailed measurements')}<small>{t('joint-by-joint form, angle statistics, every rep')}</small></summary>
      <h2 className="section-title">{t("Joint-by-joint form")}</h2>
      <section className="lg-glass fit-panel panel">
        <div className="zone-legend" style={{ marginBottom: 6 }}><span><i style={{ background: Z.good }} />{t("Correct")}</span><span><i style={{ background: Z.ok }} />{t("Moderate")}</span><span><i style={{ background: Z.bad }} />{t("Incorrect")}</span></div>
        {r.checks.map((c, i) => (
          <div key={i} className="check-row">
            <div>
              <b style={{ fontSize: '.93rem' }}>{c.label}</b> <span className="tag">{c.when}</span>
              <div className="faint" style={{ fontSize: '.8rem', marginTop: 3 }}>{t('target {a}–{b} · measured avg {avg} · {n} samples', { a: c.good[0], b: c.good[1], avg: f(c.mean, 0), n: c.samples })}</div>
            </div>
            <div>
              <div className="bar"><i style={{ width: `${c.pctGood}%`, background: Z.good }} /><i style={{ width: `${c.pctOk}%`, background: Z.ok }} /><i style={{ width: `${c.pctBad}%`, background: Z.bad }} /></div>
              <div className="faint num" style={{ fontSize: '.72rem', marginTop: 4, textAlign: 'right' }}>{c.samples ? `${Math.round(c.pctGood)}% / ${Math.round(c.pctOk)}% / ${Math.round(c.pctBad)}%` : 'not reached'}</div>
            </div>
          </div>
        ))}
      </section>

      <h2 className="section-title">{t("Angle statistics")}</h2>
      <section className="lg-glass fit-panel panel" style={{ overflowX: 'auto' }}>
        <table className="data num">
          <thead><tr><th>{t("Angle")}</th><th>{t("Mean")}</th><th>SD</th><th>{t("Min")}</th><th>{t("Max")}</th><th>Noise ±</th>{Object.keys(r.symmetry).length > 0 && <th>L/R diff</th>}</tr></thead>
          <tbody>{Object.entries(r.angles).map(([k, a]) => (
            <tr key={k}><td>{a.label}</td><td>{f(a.mean)}</td><td>{f(a.sd)}</td><td>{f(a.min)}</td><td>{f(a.max)}</td><td>{f(a.noise, 2)}</td>{Object.keys(r.symmetry).length > 0 && <td>{r.symmetry[k] !== undefined ? f(r.symmetry[k]) : ''}</td>}</tr>
          ))}</tbody>
        </table>
      </section>

      {rp && rp.list.length > 0 && (<>
        <h2 className="section-title">{t("Every rep")}</h2>
        <section className="lg-glass fit-panel panel" style={{ overflowX: 'auto' }}>
          <table className="data num">
            <thead><tr><th>#</th><th>{t("Time")}</th><th>{t("Down")}</th><th>Up</th><th>{t("Extreme")}</th><th>ROM</th><th>{t("Score")}</th><th>{t("Notes")}</th></tr></thead>
            <tbody>{rp.list.map((x) => (
              <tr key={x.index}>
                <td><span style={{ color: x.valid ? Z.good : Z.bad }}>●</span> {x.index}</td>
                <td>{f(x.durationMs / 1000)} s</td><td>{f(x.eccentricMs / 1000)}</td><td>{f(x.concentricMs / 1000)}</td>
                <td>{f(x.extreme, 0)}°</td><td>{f(x.rom, 0)}°</td><td>{Math.round(x.score * 100)}</td>
                <td style={{ fontFamily: 'var(--font)', color: 'var(--text-2)' }}>{x.fullRange ? '' : 'Short range. '}{x.faults.join(' · ')}</td>
              </tr>
            ))}</tbody>
          </table>
        </section>
      </>)}

      </details>

      {(saved.source === 'video' || saved.source === 'camera') && (<>
        <h2 className="section-title">{t("Authenticity")}</h2>
        <Authenticity s={saved} />
      </>)}

      <p className="faint" style={{ fontSize: '.78rem', marginTop: 24, lineHeight: 1.5 }}>
        Method: joint angles from on-device BlazePose image landmarks (x scaled by frame aspect), blended with its metric 3D
        world landmarks when a limb leaves the image plane, {saved.integrity || saved.forensics
          ? `zero-phase ${ex ? uploadCutoffHz(ex) : 6} Hz Butterworth filtered (uploaded clip, every native frame; angle noise is measured after this filter)`
          : 'One Euro filtered'}; reps by a two-threshold (Schmitt) trigger on the athlete's own range with a
        minimum rep time; jump height h = g·t²/8 from toe-off to contact (vertical jumps landing at take-off level only). Angle noise is the SD of raw angles about a 5-point quadratic (Savitzky–Golay) fit, white-noise corrected.
        Single-camera measurements are screening estimates, not clinical measurements.
      </p>

      <div className="row no-print" style={{ marginTop: 18, gap: 10 }}>
        <Action className="btn press" onClick={() => { if (deleteSession(id)) nav('/history'); else alert('Storage failed; deletion is held only in this tab.'); }}>{t("Delete local copy")}</Action>
        {saved.cloudId && <ConfirmAction className="btn danger" message={'Delete this session locally and its cloud result? Offline deletions wait for the next sync.'} onConfirm={() => {
          if (deleteSession(id, true)) nav('/history'); else alert('Could not persist deletion. Free device storage and retry.');
        }}>{t("Delete everywhere")}</ConfirmAction>}
      </div>
    </main>
  );
}
