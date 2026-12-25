import { Action } from '../Controls';
import {useFreshPulse} from './wearables/useLiveHeartRate';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { assessEvidence, exerciseById, standardReps, summarizeReport } from '@fitzen/engines';
import { getProfile, isEligibleSession, measureOf, type SavedSession } from '../app/store';
import { transition } from '../app/motion';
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
  const move = (by: number) => transition(() => setIndex((i) => (i + by + features.length) % features.length));
  return <section className="spotlight" data-feature={index} data-theme="dark" aria-label="Featured assessments" aria-roledescription="carousel">
    <img key={item.image} src={item.image} alt="" />
    <span className="spot-tag">{item.label}</span>
    <Link className="spot-go" to={item.to} key={index}>
      <i aria-hidden><Icon name="play" size={22} /></i>
      <div aria-live="polite"><h2>{item.title}</h2><small>{item.detail}</small></div>
      <b>{item.action}</b>
    </Link>
    <div className="spot-controls">
      <Action type="button" className="x-icon-btn" onClick={() => move(-1)} aria-label="Previous assessment"><Icon name="back" size={18}/></Action>
      <Action type="button" className="x-icon-btn" onClick={() => move(1)} aria-label="Next assessment"><Icon name="chevron" size={18}/></Action>
    </div>
  </section>;
}

const TICKS = 46;
function TrainingWeek({ sessions, now }: { sessions: SavedSession[]; now: Date }) {
  const [selection, select] = useState(6);
  const days = Array.from({ length: 7 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + i - 6));
  const trained = new Set(sessions.map(s => dayKey(new Date(s.report.startedAt))));
  const count = days.filter(d => trained.has(dayKey(d))).length;
  const selected = days[selection]!;
  const result = sessions.find(s => dayKey(new Date(s.report.startedAt)) === dayKey(selected));
  let streak = 0;
  for (const d = new Date(trained.has(dayKey(now)) ? now : days[5]!); trained.has(dayKey(d)); d.setDate(d.getDate() - 1)) streak++;

  return <section className="training-week" data-theme="dark" aria-label="Training in the last seven days">
    <header><h2>This week</h2><Link to="/progress" aria-label="View progress"><Icon name="arrow" size={18}/></Link></header>
    <div className="week-dial" role="img" aria-label={`${count} of 3 training days this week`}>
      <svg viewBox="0 0 220 128" aria-hidden>
        {Array.from({ length: TICKS }, (_, i) => <line key={i} x1="110" x2="110" y1="6" y2={i % 15 ? 20 : 26} data-lit={i / (TICKS - 1) <= Math.min(count, 3) / 3 && count > 0 || undefined}
          transform={`rotate(${-90 + i * 180 / (TICKS - 1)} 110 112)`} />)}
      </svg>
      <p><b>{count}</b><span>of 3 training days</span></p>
    </div>
    <dl className="week-facts">
      <div><dt>Streak</dt><dd>{streak} <small>{streak === 1 ? 'day' : 'days'}</small></dd></div>
      <div><dt>Last form score</dt><dd>{sessions[0] ? <>{sessions[0].report.formScore} <small>/ 100</small></> : <small>No session yet</small>}</dd></div>
    </dl>
    <div className="day-picker">{days.map((d,i) => <button type="button" key={dayKey(d)} aria-pressed={selection === i} onClick={() => transition(() => select(i))}
      aria-label={d.toLocaleDateString(undefined,{dateStyle:'full'}) + (trained.has(dayKey(d)) ? ', trained' : '')} data-trained={trained.has(dayKey(d))}>
      {d.toLocaleDateString(undefined, { weekday: 'narrow' })}<b>{d.getDate()}</b><i aria-hidden />
    </button>)}</div>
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
      <div><h1>Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}{name && <>, <em>{name}</em></>}</h1>
      <p>{now.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'})}</p></div>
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
