import { GlassButton } from '@zakisheriff/liquid-glass';
import { Appearance } from './Appearance';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useIdentity } from '../lib/supabase';
import { transition, useNearViewport } from '../app/motion';
import { Icon } from './Icon';
import { setSampleMode } from './sample';
import dusk from './art/dusk.webp';
import duskS from './art/dusk-s.webp';
import meadowS from './art/meadow-s.webp';
import appHomeS from './art/app-home-s.webp';
import meadow from './art/meadow.webp';
import appHome from './art/app-home.webp';

const steps = [
  ['camera', 'Live coaching', 'Place your phone so your full body is visible. Fitzen counts reps and gives you feedback on joint angles as you train.'],
  ['upload', 'Video analysis', 'Choose a saved clip from your device. Fitzen analyses it locally, so the video stays with you.'],
  ['reports', 'Performance reports', 'Check your range of motion, tempo and rep quality. Compare sessions of the same exercise to see what changed.'],
] as const;

const release = 'https://github.com/shivanjayb/Fitzen-AI-Sports-Talent-Assessment/releases/download/v6.1.0';

const MotionStudy = lazy(() => import('./MotionStudy'));
/** Written out so this page doesn't load the exercise engine; tests/landing.test.mjs checks it. */
const COUNT = 90;
const PHONE = '(max-width: 760px)';

function Platforms() {
  const [ios, setIos] = useState(false);
  return <>
    <div className="ld-platforms">
      <GlassButton size="sm" href={release+'/Fitzen-6.1.0-Android.apk'}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fillRule="evenodd" d="M4 4l1-.6 2.6 4.1a12 12 0 0 1 8.8 0L19 3.4l1 .6-2.5 4.1A11 11 0 0 1 23 17H1a11 11 0 0 1 5.5-8.9ZM7 12a1.1 1.1 0 1 0 0 2.2A1.1 1.1 0 1 0 7 12Zm10 0a1.1 1.1 0 1 0 0 2.2A1.1 1.1 0 1 0 17 12Z"/></svg>
        Download Android APK
      </GlassButton>
      <GlassButton size="sm" type="button" aria-expanded={ios} aria-controls="ios-options" onClick={() => transition(() => setIos(!ios))}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 18h4M10 5h4"/></svg>
        iOS options <span aria-hidden="true">{ios?'−':'+'}</span>
      </GlassButton>
    </div>
    <div id="ios-options" hidden={!ios} className="ld-ios">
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
  const [study, near] = useNearViewport<HTMLElement>('500px');
  const coach = user ? '/coach' : '/auth?next=%2Fcoach';
  useEffect(() => {
    document.documentElement.classList.add('x-root');
    return () => document.documentElement.classList.remove('x-root');
  }, []);
  const start = <>
    <Link className="ld-pill solid" to="/home" onClick={() => setSampleMode(false)}>Continue on web</Link>
    <Link className="ld-pill" to="/home" onClick={() => setSampleMode(true)}>Explore demo</Link>
  </>;
  return <div className="x ld">
    <section className="ld-hero" data-theme="dark">
      <picture><source media={PHONE} srcSet={duskS} /><img className="ld-sky" src={dusk} alt="" {...{ fetchpriority: 'high' }} /></picture>
      <header>
        <Link className="ld-brand" to="/" aria-label="Fitzen"><img src="/brand/performance.svg" width="30" height="30" alt="" /><span translate="no">fitzen</span></Link>
        <nav aria-label="Explore">
          <a href="#how">How it works</a><Link to="/train">Exercises</Link><Link to={coach}>For coaches</Link>
        </nav>
        <div className="ld-account"><Appearance />{user ? <Link className="ld-pill solid small" to="/home">Dashboard</Link> :
          <><Link className="ld-pill small ld-signin" to="/auth">Sign in</Link><Link className="ld-pill solid small" to="/auth?mode=create">Get started</Link></>}</div>
      </header>
      <div className="ld-copy">
        <span className="ld-tag">On-device motion analysis</span>
        <h1>Every move,<br />measured.</h1>
        <p>Use your camera to count reps, check your form and track progress across {COUNT} exercises.</p>
        <div className="ld-actions">{start}</div>
      </div>
      <div className="ld-window"><picture><source media={PHONE} srcSet={appHomeS} /><img src={appHome} width="1440" height="900" alt="The Fitzen home screen, shown with sample data: today’s advice over a photo of a runner, then recovery, sleep and strain" /></picture></div>
      <picture><source media={PHONE} srcSet={meadowS} /><img className="ld-meadow" src={meadow} alt="" /></picture>
      <p className="ld-fact">{COUNT} exercises</p>
      <p className="ld-fact end">Video never leaves your device</p>
    </section>
    <main>
      <section id="how" className="ld-how" aria-labelledby="how-title">
        <h2 id="how-title">How it works</h2>
        <ol>{steps.map(([icon, title, body]) => <li key={icon}><Icon name={icon} size={26} /><h3>{title}</h3><p>{body}</p></li>)}</ol>
      </section>
      <section ref={study} className="ld-motion" data-theme="dark" aria-labelledby="motion-title">
        <div><h2 id="motion-title">See your form as you move.</h2>
          <p>Fitzen follows your joints through each rep and shows green, amber or red while you train. The report afterwards tells you what to work on.</p>
          <Link className="ld-pill solid" to="/train">Browse exercises</Link></div>
        {near ? <Suspense fallback={<div className="ld-demo" />}><MotionStudy /></Suspense> : <div className="ld-demo" />}
      </section>
      <section className="ld-get" aria-labelledby="get-title">
        <div><h2 id="get-title">On the web, or on your phone.</h2>
          <p>Open Fitzen in any modern browser, or install the app.</p></div>
        <Platforms />
      </section>
      <section className="ld-close" data-theme="dark">
        <img src={dusk} alt="" loading="lazy" />
        <h2>See your form.<br />Own your progress.</h2>
        <div className="ld-actions">{start}</div>
      </section>
    </main>
    <footer><span>© Fitzen</span><Link to="/train">Exercises</Link><Link to={coach}>For coaches</Link><Link to="/privacy">Privacy &amp; data</Link></footer>
  </div>;
}
