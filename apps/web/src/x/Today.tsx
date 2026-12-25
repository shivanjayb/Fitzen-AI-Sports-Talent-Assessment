import { GlassRow, Action, RouteAction } from '../Controls';
import {useFreshPulse} from './wearables/useLiveHeartRate';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { assessEvidence, exerciseById, standardReps, summarizeReport } from '@fitzen/engines';
import { getProfile, isEligibleSession, measureOf, type SavedSession } from '../app/store';
import { Icon } from './ui';
import run from './art/run.webp';
import strength from './art/strength.webp';
import jump from './art/jump.webp';

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const features = [
  { image: run, label: 'Guided assessment', title: 'Full-body check', detail: 'Jump, squat, push-up and plank', action: 'Start assessment', to: '/guided' },
  { image: strength, label: 'Strength', title: 'Goblet squat', detail: 'Check depth and control with a weight', action: 'View exercise', to: '/exercise/goblet-squat' },
  { image: jump, label: 'Power', title: 'Vertical jump', detail: 'Measure your countermovement jump', action: 'View exercise', to: '/exercise/countermovement-jump' },
];

function Spotlight() {
  const [index, setIndex] = useState(0);
  const item = features[index]!;
  const move = (by: number) => setIndex((i) => (i + by + features.length) % features.length);
  return <section className="spotlight" data-feature={index} aria-label="Featured assessments" aria-roledescription="carousel">
    <img key={item.image} src={item.image} alt="" />
    <div className="spot-copy" key={index} aria-live="polite">
      <span><Icon name="flag" size={15} />{item.label}</span>
      <h2>{item.title}</h2>
      <p>{item.detail}</p>
      <RouteAction className="x-btn ghost" to={item.to}><Icon name="play" size={17} />{item.action}</RouteAction>
    </div>
    <div className="spot-controls" data-theme="dark">
      <Action type="button" onClick={() => move(-1)} aria-label="Previous assessment"><Icon name="back" size={18}/></Action>
      <span>{index + 1} / {features.length}</span>
      <Action type="button" onClick={() => move(1)} aria-label="Next assessment"><Icon name="chevron" size={18}/></Action>
    </div>
  </section>;
}

function TrainingWeek({ sessions, now }: { sessions: SavedSession[]; now: Date }) {
  const [selection, select] = useState(6);
  const days = Array.from({ length: 7 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + i - 6));
  const trained = new Set(sessions.map(s => dayKey(new Date(s.report.startedAt))));
  const count = days.filter(d => trained.has(dayKey(d))).length;
  const selected = days[selection]!;
  const result = sessions.find(s => dayKey(new Date(s.report.startedAt)) === dayKey(selected));
  let streak = 0;
  for (const d = new Date(trained.has(dayKey(now)) ? now : days[5]!); trained.has(dayKey(d)); d.setDate(d.getDate() - 1)) streak++;

  return <section className="training-week" aria-label="Training in the last seven days">
    <header><h2>Weekly activity</h2><Link to="/progress" aria-label="View progress"><Icon name="arrow" size={18}/></Link></header>
    <div className="goal-line">
      <div className="week-dial">
        <svg viewBox="0 0 120 120" fill="none" strokeWidth="9" aria-hidden>
          <defs><linearGradient id="week-glow" x2="1" y2="1"><stop stopColor="#ff722f"/><stop offset="1" stopColor="#ffc373"/></linearGradient></defs>
          <circle cx="60" cy="60" r="52" stroke="var(--x-line-strong)" pathLength="90" strokeDasharray="2.4 .6"/>
          <circle className="week-arc" cx="60" cy="60" r="52" stroke="url(#week-glow)" pathLength="3" strokeDasharray={`${Math.min(count,3)} 3`} transform="rotate(-90 60 60)" />
        </svg>
        <span>{count}<small>/3</small></span>
      </div>
      <div><b>Training days</b><p>{count >= 3 ? 'Weekly goal reached' : count ? 'Keep building your week' : 'Start with one session'}</p>
        <span><Icon name="vitals" size={15}/>{streak} day streak</span>
      </div>
    </div>
    <div className="day-picker">{days.map((d,i) => <GlassRow type="button" key={dayKey(d)} aria-pressed={selection === i} onClick={() => select(i)}
      aria-label={d.toLocaleDateString(undefined,{dateStyle:'full'}) + (trained.has(dayKey(d)) ? ', trained' : '')} data-trained={trained.has(dayKey(d))}>
      {d.toLocaleDateString(undefined, { weekday: 'narrow' })}<b>{d.getDate()}</b>
    </GlassRow>)}</div>
    <footer aria-live="polite">{result ? <Link to={`/results/${result.id}`}>{result.report.name} <Icon name="arrow" size={14}/></Link>
      : <span>{selection === 6 ? 'No measured session today' : 'No measured session on ' + selected.toLocaleDateString(undefined,{day:'numeric',month:'short'})}</span>}
      <Link to="/history">History</Link></footer>
  </section>;
}

export default function Today({ sessions }: { sessions: SavedSession[] }) {
  const pulse=useFreshPulse();
  const real = sessions.filter(isEligibleSession);
  const last = real[0];
  const ex = last ? exerciseById(last.report.exerciseId) : undefined;
  const evidence = last ? assessEvidence(ex, last.report, last.view) : null;
  const summary = last && evidence ? summarizeReport(ex, last.report, evidence) : null;
  const m = last ? measureOf(last.report) : null;
  const value = m ? (m.metric === 'reps' ? standardReps(last!.report) ?? m.value : m.value) : null;
  const name = getProfile().name.trim().split(' ')[0];
  const now = new Date();
  const hour = now.getHours();
  return <>
    <div className="day-intro">
      <div><span>{now.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'})}</span>
      <h1>Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}{name && <>, <em>{name}</em></>}</h1></div>
      <div><Link to="/compete" aria-label="Leaderboards"><Icon name="trophy" size={18}/><span>Leaderboards</span></Link>
        <Link to="/train" aria-label="Browse movements"><Icon name="train" size={18}/><span>Browse movements</span></Link></div>
    </div>
    {pulse && <div className="last-check"><Link to="/integrations">Live heart rate · {pulse.bpm} bpm {pulse.above && ' · Personal limit reached'}</Link></div>}
    <div className="day-layout"><Spotlight/><TrainingWeek sessions={real} now={now}/></div>
    {last && ex && m && value !== null && <div className="last-check">
      <Link to={`/results/${last.id}`}><Icon name="reports" size={20}/><span>Last result · {last.report.name}<b>{Number(value.toFixed(1))} {m.unit} · Form {last.report.formScore}/100</b></span></Link>
      <span>{evidence?.level === 'strong' ? 'Strong evidence' : 'Limited evidence'}{summary?.focus && <> · {summary.focus.title}</>}</span>
      <Link to={`/exercise/${ex.id}`}>Retest <Icon name="arrow" size={16}/></Link>
    </div>}
  </>;
}
