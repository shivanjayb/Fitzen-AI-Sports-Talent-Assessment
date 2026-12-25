import { Action, RouteAction } from '../Controls';
import { GlassButton, GlassInput } from '@zakisheriff/liquid-glass';
import { Appearance } from './Appearance';
import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import Assistant from '../app/Assistant';
import { openAssistant } from '../app/openAssistant';
import { getProfile, syncHistory } from '../app/store';
import { syncWellness } from '../app/wellnessStore';
import { supabase, useIdentity } from '../lib/supabase';
import { signOut } from '../lib/auth';
import { useSlider } from '../app/motion';
import { ExploreProvider, Icon, Toast, toast, type IconName } from './ui';
import { setSampleMode, useSampleMode } from './sample';
import { pendingRequests } from '../app/Messages';

const HEALTH = /^\/(vitals|body|sleep|nutrition|journal|blood-records|integrations)/;
const NAV: Array<{ to: string; label: string; icon: IconName; also?: RegExp }> = [
  { to: '/home', label: 'Home', icon: 'home' },
  { to: '/train', label: 'Train', icon: 'train', also: /^\/(app|exercise|search|guided)/ },
  { to: '/reports', label: 'Reports', icon: 'reports', also: /^\/(history|results|progress)/ },
  { to: '/vitals', label: 'Health', icon: 'heart', also: HEALTH },
  { to: '/compete', label: 'Compete', icon: 'trophy' },
];
const healthLinks: typeof NAV = [
  { to: '/vitals', label: 'Vitals', icon: 'vitals' },
  { to: '/body', label: 'Body', icon: 'body' },
  { to: '/nutrition', label: 'Nutrition', icon: 'nutrition' },
  { to: '/journal', label: 'Journal', icon: 'journal' },
  { to: '/sleep', label: 'Sleep', icon: 'sleep' },
  { to: '/blood-records', label: 'Blood records', icon: 'labs' },
  { to: '/integrations', label: 'Sources', icon: 'link' },
];


const TABS: Array<{ to: string; label: string; icon: IconName; match: RegExp }> = [
  { to: '/home', label: 'Home', icon: 'home', match: /^\/home/ },
  { to: '/train', label: 'Train', icon: 'train', match: /^\/(train|app|exercise|search|guided)/ },
  { to: '/reports', label: 'Reports', icon: 'reports', match: /^\/(reports|history|results|progress|messages)/ },
  { to: '/vitals', label: 'Health', icon: 'heart', match: HEALTH },
  { to: '/profile', label: 'Profile', icon: 'user', match: /^\/(profile|privacy|coach|admin)/ },
];


const stamp = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export default function XShell() {
  const loc = useLocation();
  const nav = useNavigate();
  const identity = useIdentity();
  const sample = useSampleMode();
  const menu = useRef<HTMLDetailsElement>(null);
  const top = useSlider<HTMLElement>(loc.pathname), dock = useSlider<HTMLElement>(loc.pathname);
  const sections = useRef<HTMLElement>(null);
  useEffect(() => { // on phones the health sections scroll sideways: keep the current one in view
    const el = sections.current, on = el?.querySelector<HTMLElement>('[aria-current]');
    if (el && on) el.scrollLeft += on.getBoundingClientRect().left - el.getBoundingClientRect().left - (el.clientWidth - on.offsetWidth) / 2;
  }, [loc.pathname]);
  const [syncing, setSyncing] = useState(false);
  const [updated, setUpdated] = useState(stamp);
  const [ask, setAsk] = useState('');
  const [requests, setRequests] = useState(0);
  // Requests waiting for an answer: checked on sign-in and on each page change (cheap, one RPC).
  useEffect(() => { if (identity.user) void pendingRequests().then(setRequests, () => setRequests(0)); else setRequests(0); }, [identity.user?.id, loc.pathname]);
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  useEffect(() => {
    document.documentElement.classList.add('x-root');
    return () => document.documentElement.classList.remove('x-root');
  }, []);
  useEffect(() => {
    if (menu.current) menu.current.open = false;
  }, [loc.pathname]);
  useEffect(() => {
    const close = (e: PointerEvent) => { if (menu.current && !menu.current.contains(e.target as Node)) menu.current.open = false; };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && menu.current?.open) { menu.current.open = false; menu.current.querySelector('summary')?.focus(); } };
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc); };
  }, []);

  const refresh = async () => {
    setSyncing(true);
    try { await Promise.all([syncHistory(), syncWellness()]); } catch { /* offline: keep local records */ }
    setSyncing(false); setUpdated(stamp());
    toast(identity.user ? 'Saved records refreshed. Manage sources to connect a wearable.' : 'Records on this device refreshed. Sign in to sync them.');
  };
  const name = getProfile().name.trim() || identity.user?.email?.split('@')[0] || 'Guest';

  return <div className="x">
    <div className="x-frame" data-section={HEALTH.test(loc.pathname) ? 'health' : loc.pathname === '/home' ? 'home' : undefined}>
      <header className="x-topbar">
        <Link to="/home" className="x-brand" aria-label="Fitzen — home">
          <img className="x-logo" src="/brand/performance.svg" alt="" width="30" height="30" /><span className="x-brand-name" translate="no">fit<b>zen</b></span>
        </Link>
        <nav ref={top} className="x-nav" aria-label="Sections">
          {NAV.map(n => <Link key={n.to} to={n.to} aria-current={loc.pathname === n.to || n.also?.test(loc.pathname) ? 'page' : undefined}>
            <Icon name={n.icon} /><span>{n.label}</span>
          </Link>)}
        </nav>
        <div className="x-topbar-end">
          {sample && <span className="x-demo-pill" role="status" title="You’re exploring made-up wellness readings. Your training sessions and reports are real.">
            <b>Sample data</b><span className="sr-only">. Wellness readings are made up until a wearable is connected.</span>
            <Action className="x-text-button" style={{ fontSize: 12 }} onClick={() => { setSampleMode(false); toast('Sample data hidden. Your own records are shown.'); }}>Exit</Action>
          </span>}
          <form className="fit-ask" role="search" onSubmit={(e) => { e.preventDefault(); openAssistant({ kind: 'help' }, ask.trim() || undefined); setAsk(''); }}>
            <GlassInput type="search" onClear={() => setAsk('')} value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="Ask Fitzen…" aria-label="Ask Fitzen about your training and health" autoComplete="off" maxLength={4000} />
          </form>
          <Appearance />
          <GlassButton size="md" icon={<Icon name="refresh" />} aria-label="Refresh data" title={`Records updated ${updated}`} disabled={syncing} onClick={refresh} />
          <span className="sr-only" role="status">{syncing ? 'Updating your data…' : `Records updated ${updated}`}</span>
          <details ref={menu} className="x-menu">
            <summary className="x-icon-btn" aria-label={requests > 0 ? `Account menu, ${requests} new requests` : 'Account menu'} style={{ position: 'relative' }}><Icon name="menu" />{requests > 0 && <span className="fz-dot" style={{ position: 'absolute', top: -4, right: -4 }} aria-hidden>{requests}</span>}</summary>
            <div className="x-popover">
              <div className="who"><span className="x-avatar">{name[0]!.toUpperCase()}</span><span style={{ minWidth: 0 }}><b>{name}</b><small>{identity.user?.email ?? 'Saved on this device'}</small></span></div>
              <Link to="/profile"><Icon name="user" />Profile &amp; settings</Link>
              <Link to="/compete"><Icon name="trophy" />Leaderboards &amp; friends</Link>
              <Link to="/messages"><Icon name="people" />Messages{requests > 0 && <span className="fz-dot" aria-label={`${requests} new requests`}>{requests}</span>}</Link>
              <Link to="/coach"><Icon name="flag" />Coach portal</Link>
              <Link to="/integrations"><Icon name="link" />Integrations</Link>
              <Link to="/privacy"><Icon name="shield" />Privacy &amp; data</Link>
              {identity.user
                ? <Action className="x-signout" onClick={async () => { await signOut(supabase); nav('/home'); toast('Signed out.'); }}><Icon name="signout" />Sign out</Action>
                : <Link to="/auth" className="x-signout"><Icon name="signout" />Sign in</Link>}
            </div>
          </details>
        </div>
      </header>
      {HEALTH.test(loc.pathname) && <nav ref={sections} className="fit-sections" aria-label="Health sections">
        {healthLinks.map(n => <RouteAction className={loc.pathname === n.to ? "x-btn small" : "x-btn ghost small"} key={n.to} to={n.to} aria-current={loc.pathname === n.to ? 'page' : undefined}>
          <Icon name={n.icon} size={17}/>{n.label}
        </RouteAction>)}
      </nav>}
      <main id="main-content" tabIndex={-1} style={{ outline: 0, flex: 1 }}>
        {!online && <div className="fz-offline" role="status"><i aria-hidden />Offline. Assessments and reports still work on this device; syncing resumes when you reconnect.</div>}
        <ExploreProvider><div key={loc.pathname} className="fz-view" data-screen={loc.pathname.split('/')[1]}><Outlet /></div></ExploreProvider>
      </main>
      <nav ref={dock} className="dock" aria-label="Main">
        {TABS.map(x => <Link key={x.to} to={x.to} aria-current={x.match.test(loc.pathname) ? 'page' : undefined}><Icon name={x.icon} /><span>{x.label}</span></Link>)}
      </nav>
    </div>
    <Toast />
    <Assistant />
  </div>;
}
