import { GlassRow, RouteAction } from '../Controls';
import { GlassButton, GlassCard, GlassSegmented } from '@zakisheriff/liquid-glass';
import { Appearance } from './Appearance';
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

const release = 'https://github.com/shivanjayb/Fitzen-AI-Sports-Talent-Assessment/releases/download/v6.1.0';

function MotionStudy() {
  const [balance, setBalance] = useState(false);
  const points = balance
    ? [[358,268],[610,266],[726,552],[1130,560],[1147,912]]
    : [[368,386],[377,586],[533,430],[575,745],[454,785],[436,1045]];
  return <div className="pf-demo">
    <div className="pf-study" key={String(balance)}>
      <img src={balance ? '/brand/warrior.webp' : '/brand/squat.webp'}
        width={balance ? 1536 : 1280} height={balance ? 1024 : 1280}
        alt={balance ? 'Athlete holding Warrior II' : 'Athlete performing a barbell back squat'} />
      <svg aria-hidden="true" viewBox={balance ? '0 0 1536 1024' : '0 0 1280 1280'} fill="none">
        <polyline className="pf-track" pathLength="1" points={points.map(p => p.join(',')).join(' ')} />
        {points.map(([cx,cy]) => <g key={cx}>
          <circle cx={cx} cy={cy} r="19" stroke="#fff" fill="#ff661dcc" strokeWidth="3"/>
          <circle cx={cx} cy={cy} r="7" fill="white"/>
        </g>)}
      </svg>
    </div>
    <GlassSegmented options={['Back squat', 'Warrior II']} aria-label="Illustrated exercises"
      value={Number(balance)} onChange={i => setBalance(Boolean(i))} />
  </div>;
}

function Platforms() {
  const [ios, setIos] = useState(false);
  return <>
    <div className="pf-platforms">
      <GlassButton size="sm" href={release+'/Fitzen-6.1.0-Android.apk'}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fillRule="evenodd" d="M4 4l1-.6 2.6 4.1a12 12 0 0 1 8.8 0L19 3.4l1 .6-2.5 4.1A11 11 0 0 1 23 17H1a11 11 0 0 1 5.5-8.9ZM7 12a1.1 1.1 0 1 0 0 2.2A1.1 1.1 0 1 0 7 12Zm10 0a1.1 1.1 0 1 0 0 2.2A1.1 1.1 0 1 0 17 12Z"/></svg>
        Download Android APK
      </GlassButton>
      <GlassButton size="sm" type="button" aria-expanded={ios} aria-controls="ios-options" onClick={()=>setIos(!ios)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 18h4M10 5h4"/></svg>
        iOS options <span aria-hidden="true">{ios?'−':'+'}</span>
      </GlassButton>
    </div>
    <div id="ios-options" hidden={!ios} className="pf-ios">
      <strong>On iPhone</strong>
      <p>Open Fitzen in Safari and choose Share → Add to Home Screen. The native app isn’t on the App Store yet.</p>
      <Link to="/home">Open web app</Link>
      <a href={release+'/Fitzen-6.1.0-iOS-Simulator-arm64.zip'}>iOS Simulator for Mac</a>
      <a href={release+'/Fitzen-6.1.0-iOS-Source.zip'}>Xcode source</a>
    </div>
  </>;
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
      <div className="pf-actions"><Appearance />{user ? <RouteAction className="pf-button" to="/home">Dashboard <Icon name="arrow"/></RouteAction> :
        <><RouteAction className="x-text-button" to="/auth">Sign in</RouteAction><RouteAction className="pf-button" to="/auth?mode=create">Get started <Icon name="arrow"/></RouteAction></>}</div>
    </header>
    <main>
      <section className="pf-hero" data-theme="dark">
        <MotionStudy />
        <div className="pf-copy">
          <div className="pf-label">On-device motion analysis</div>
          <h1>Every move,<br/><span>measured.</span></h1>
          <p>Use your camera to count reps, check your form and track progress across {EXERCISES.length} exercises.</p>
          <div className="pf-actions">
            <RouteAction className="pf-button primary" to="/home" onClick={()=>setSampleMode(false)}>Continue on web <Icon name="arrow"/></RouteAction>
            <RouteAction className="pf-button demo" to="/home" onClick={() => setSampleMode(true)}><svg width="14" height="16" viewBox="0 0 14 16" aria-hidden><path fill="currentColor" d="M2 1L13 8 2 15Z"/></svg>Explore demo</RouteAction>
          </div>
          <Platforms />
        </div>
      </section>
      <section id="how" aria-label="How it works">
        {steps.map(([icon,title,summary,body],i) => <article key={icon}><GlassCard radius="24px" padding="20px">
          <GlassRow type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
            <Icon name={icon}/><span><strong>{title}</strong>{summary}</span><b aria-hidden>{open === i ? '−' : '+'}</b>
          </GlassRow>
          {open === i && <p>{body}</p>}
        </GlassCard></article>)}
      </section>
    </main>
    <footer><span>© Fitzen</span><Link to="/train">Exercises</Link><Link to={user ? '/coach' : '/auth?next=%2Fcoach'}>For coaches</Link><Link to="/privacy">Privacy &amp; data</Link></footer>
  </div>;
}
