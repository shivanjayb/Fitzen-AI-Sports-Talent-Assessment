import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EXERCISES } from '@fitzen/engines';
import { useIdentity } from '../lib/supabase';
import { Icon } from './ui';
import { setSampleMode } from './sample';
import './xeyo.css';
import './auth.css';
import './fitzen.css';
import './performance.css';

const steps = [
  ['camera', 'Live coaching', 'See your form as you move.', 'Place your phone so your full body is visible. Fitzen counts reps and gives you feedback on joint angles as you train.'],
  ['upload', 'Video analysis', 'Review a recording offline.', 'Choose a saved clip from your device. Fitzen analyses it locally, so the video stays with you.'],
  ['reports', 'Performance reports', 'Track changes over time.', 'Check your range of motion, tempo and rep quality. Compare sessions of the same exercise to see what changed.'],
] as const;

function MotionStudy() {
  return <div className="pf-study" aria-hidden="true">
    <img src="/brand/sprint.webp" width="1536" height="1024" alt="" />
    <svg viewBox="0 0 1536 1024" fill="none">
      <path className="pf-track" pathLength="1" d="M1400 485 1180 200 895 244 1080 720 555 820 622 1040" />
      <path d="M1090 214 A91 91 0 0 0 1236 272" stroke="#ff641e" strokeWidth="3"/>
      <text x="1125" y="346" fill="white" fontSize="26" fontFamily="monospace">119°</text>
      {[[1400,485],[1180,200],[895,244],[1080,720],[555,820]].map(([cx,cy]) =>
        <g key={cx}><circle cx={cx} cy={cy} r="20" stroke="#ff671f" fill="#ff591733" strokeWidth="2"/><circle cx={cx} cy={cy} r="7" fill="white"/></g>)}
    </svg>
  </div>;
}

export default function XLanding() {
  const { user } = useIdentity();
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    document.documentElement.classList.add('x-root');
    return () => document.documentElement.classList.remove('x-root');
  }, []);
  return <div className="x pf">
    <header>
      <Link className="pf-brand" to="/"><img src="/brand/performance.svg" width="36" height="36" alt="" />fitzen</Link>
      <nav aria-label="Explore">
        <a href="#how">How it works</a><Link to="/train">Exercises</Link>
        <Link to={user ? '/coach' : '/auth?next=%2Fcoach'}>For coaches</Link>
      </nav>
      <div className="pf-actions">{user ? <Link className="pf-button" to="/home">Dashboard <Icon name="arrow"/></Link> :
        <><Link to="/auth">Sign in</Link><Link className="pf-button" to="/auth?mode=create">Get started <Icon name="arrow"/></Link></>}</div>
    </header>
    <main>
      <section className="pf-hero">
        <MotionStudy />
        <div className="pf-copy">
          <div className="pf-label">AI sports assessment</div>
          <h1>Train with<br/><span>precision.</span></h1>
          <p>Turn your phone camera into a personal coach. Check your form, count reps and track progress across {EXERCISES.length} exercises.</p>
          <div className="pf-actions">
            <Link className="pf-button primary" to={user ? '/train' : '/auth?mode=create'}>{user ? 'Start training' : 'Get started free'} <Icon name="arrow"/></Link>
            <Link className="pf-button demo" to="/home" onClick={() => setSampleMode(true)}><svg width="14" height="16" viewBox="0 0 14 16" aria-hidden><path fill="currentColor" d="M2 1L13 8 2 15Z"/></svg>Explore demo</Link>
          </div>
        </div>
        <small>Motion analysis · Illustration</small>
      </section>
      <section id="how" aria-label="How it works">
        {steps.map(([icon,title,summary,body],i) => <article key={icon}>
          <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
            <Icon name={icon}/><span><strong>{title}</strong>{summary}</span><b aria-hidden>{open === i ? '−' : '+'}</b>
          </button>
          {open === i && <p>{body}</p>}
        </article>)}
      </section>
    </main>
    <footer><span>© Fitzen</span><Link to="/train">Exercises</Link><Link to={user ? '/coach' : '/auth?next=%2Fcoach'}>For coaches</Link><Link to="/privacy">Privacy &amp; data</Link></footer>
  </div>;
}
