import { RouteAction } from '../Controls';
import { GlassButton, GlassSegmented } from '@zakisheriff/liquid-glass';
import { Appearance } from './Appearance';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EXERCISES } from '@fitzen/engines';
import { useIdentity } from '../lib/supabase';
import { Icon } from './ui';
import { DotNumber } from './Dots';
import { setSampleMode } from './sample';
import run from './art/run.webp';
import './xeyo.css';
import './auth.css';
import './fitzen.css';
import './performance.css';

const steps = [
  ['camera', 'Live coaching', 'Place your phone so your full body is visible. Fitzen counts reps and gives you feedback on joint angles as you train.'],
  ['upload', 'Video analysis', 'Choose a saved clip from your device. Fitzen analyses it locally, so the video stays with you.'],
  ['reports', 'Performance reports', 'Check your range of motion, tempo and rep quality. Compare sessions of the same exercise to see what changed.'],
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
/** The product itself, rising out of the hero. Figures are the built-in demo's own report, and say so. */
function ProductWindow() {
  return <section className="pf-window" aria-label="Inside Fitzen">
    <div className="pf-camera" data-theme="dark"><h2>Live view</h2><MotionStudy /></div>
    <div className="pf-report">
      <div className="pf-panel jet" data-theme="dark">
        <h2>Form score</h2>
        <div className="pf-score"><DotNumber value={89} height={104} /><span>out of 100</span></div>
        <p>From the built-in bodyweight squat demo.</p>
      </div>
      <div className="pf-panel">
        <h2>Reps to standard</h2>
        <div className="pf-reps" role="img" aria-label="5 of 6 reps to standard">{[1, 1, 1, 1, 1, 0].map((ok, i) => <i key={i} data-ok={!!ok} />)}</div>
        <p>5 of 6 reached full depth. The report shows which one missed.</p>
      </div>
    </div>
  </section>;
}

export default function XLanding() {
  const { user } = useIdentity();
  useEffect(() => {
    document.documentElement.classList.add('x-root');
    return () => document.documentElement.classList.remove('x-root');
  }, []);
  const coach = user ? '/coach' : '/auth?next=%2Fcoach';
  return <div className="x pf">
    <div className="pf-top" data-theme="dark">
      <img className="pf-sky" src={run} width={1983} height={793} alt="" />
      <header>
        <Link className="pf-brand" to="/"><img src="/brand/performance.svg" width="36" height="36" alt="" />fitzen</Link>
        <nav aria-label="Explore">
          <a href="#how">How it works</a><Link to="/train">Exercises</Link><Link to={coach}>For coaches</Link>
        </nav>
        <div className="pf-actions"><Appearance />{user ? <RouteAction className="pf-button" to="/home">Dashboard</RouteAction> :
          <><RouteAction className="x-text-button" to="/auth">Sign in</RouteAction><RouteAction className="pf-button" to="/auth?mode=create">Get started</RouteAction></>}</div>
      </header>
      <div className="pf-copy">
        <h1>Every move, measured.</h1>
        <p>Your camera counts the reps, checks your form and tracks your progress across {EXERCISES.length} exercises.</p>
        <div className="pf-actions">
          <RouteAction className="pf-button primary" to="/home" onClick={() => setSampleMode(false)}>Continue on web</RouteAction>
          <RouteAction className="pf-button demo" to="/home" onClick={() => setSampleMode(true)}>Explore demo</RouteAction>
        </div>
      </div>
    </div>
    <main>
      <ProductWindow />
      <section id="how" aria-labelledby="how-title">
        <h2 id="how-title">Train in front of a camera. Leave with a report.</h2>
        <div className="pf-steps">
          {steps.map(([icon, title, body]) => <article key={icon}><Icon name={icon} size={26} /><h3>{title}</h3><p>{body}</p></article>)}
        </div>
      </section>
      <section className="pf-close" data-theme="dark" aria-labelledby="close-title">
        <img src="/brand/sprint.webp" width={1536} height={1024} alt="" loading="lazy" />
        <div>
          <h2 id="close-title">Start with four tests.</h2>
          <p>Jump, squat, push-up and plank. No account needed, and your video never leaves your device.</p>
          <div className="pf-actions"><RouteAction className="pf-button primary" to="/guided">Start assessment</RouteAction></div>
          <Platforms />
        </div>
      </section>
    </main>
    <footer><span>© Fitzen</span><Link to="/train">Exercises</Link><Link to={coach}>For coaches</Link><Link to="/privacy">Privacy &amp; data</Link></footer>
  </div>;
}
