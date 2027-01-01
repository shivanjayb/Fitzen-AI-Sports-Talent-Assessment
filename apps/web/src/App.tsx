import { Suspense, useEffect, useLayoutEffect, useState, type ComponentType } from 'react';
import { BrowserRouter, matchPath, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { useIdentity } from './lib/supabase';
import { syncHistory } from './app/store';
import { syncWellness } from './app/wellnessStore';
import { useLanguage } from './app/language';
import { morph } from './x/motion';

// Assessments work locally. Optional accounts sync profiles and reports; video stays on-device.
/** A page in its own file. warm() fetches it early; once fetched it renders at once, so a transition never shows a spinner. */
function page(load: () => Promise<{ default: ComponentType }>) {
  let Ready: ComponentType | undefined, failed: unknown, loading: Promise<void> | undefined;
  const warm = () => loading ??= (failed = undefined, load().then((m) => { Ready = m.default; }, (e) => { failed = e; loading = undefined; })); // a failed early fetch is retried on the real visit
  const Page = () => { if (!Ready) throw failed ?? warm(); return <Ready />; };
  return Object.assign(Page, { warm });
}
const Landing = page(() => import('./x/XLanding')), Auth = page(() => import('./x/XAuth')), Shell = page(() => import('./x/XShell'));
const Session = page(() => import('./app/Session')), Consent = page(() => import('./app/Consent'));
const VIEWS = {
  '/home': page(() => import('./x/Home')), '/train': page(() => import('./x/Train')), '/reports': page(() => import('./x/Reports')),
  '/vitals': page(() => import('./x/Vitals')), '/sleep': page(() => import('./x/Sleep')), '/body': page(() => import('./x/Body')),
  '/nutrition': page(() => import('./x/Nutrition')), '/journal': page(() => import('./x/Journal')), '/blood-records': page(() => import('./x/Labs')),
  '/profile': page(() => import('./x/Profile')), '/integrations': page(() => import('./x/Integrations')), '/privacy': page(() => import('./x/Privacy')),
  '/app': page(() => import('./app/Home')), '/search': page(() => import('./app/Home').then(({ default: Home }) => ({ default: () => <Home search /> }))), '/exercise/:id': page(() => import('./app/Exercise')), '/progress': page(() => import('./app/Progress')),
  '/compete': page(() => import('./app/Compete')), '/messages': page(() => import('./app/Messages')), '/history': page(() => import('./app/History')),
  '/validation': page(() => import('./app/Validation')), '/guided': page(() => import('./app/Guided')), '/results/:id': page(() => import('./app/Results')),
  '/coach': page(() => import('./app/Coach')), '/admin': page(() => import('./app/Admin')), '/dashboard-old': page(() => import('./app/Dashboard')),
};
const ORDER = ['/home', '/train', '/reports', '/vitals', '/compete', '/profile'];

/** Fetch whatever a path needs. Called for the first page, on hover or touch of a link, and when the browser is idle. */
function warm(path: string): Promise<unknown> {
  if (path === '/') return Landing.warm();
  if (path.startsWith('/auth')) return Auth.warm();
  if (path.startsWith('/train/')) return Session.warm();
  if (path === '/consent') return Consent.warm();
  const view = Object.entries(VIEWS).find(([pattern]) => matchPath(pattern, path))?.[1];
  return Promise.all([Shell.warm(), view?.warm()]);
}
void warm(location.pathname);
for (const type of ['pointerover', 'touchstart', 'focusin']) addEventListener(type, (e) => {
  const link = (e.target as Element).closest?.('a[href^="/"]');
  if (link) void warm(new URL((link as HTMLAnchorElement).href).pathname);
}, { passive: true });

/** The location on screen. It follows the address once the next page is ready, inside a page transition. */
function useShown() {
  const target = useLocation(), [shown, setShown] = useState(target);
  useLayoutEffect(() => {
    if (target === shown) return;
    if (target.pathname === shown.pathname) { setShown(target); return; }
    let live = true;
    document.documentElement.dataset.going = '';
    const at = (p: string) => ORDER.findIndex((x) => p.startsWith(x));
    void warm(target.pathname).then(() => {
      if (!live) return;
      const from = at(shown.pathname), to = at(target.pathname);
      morph(() => setShown(target), 'page', from < 0 || to < 0 ? 0 : Math.sign(to - from));
    });
    return () => { live = false; delete document.documentElement.dataset.going; };
  }, [target, shown]);
  // Every page starts at the top (the browser keeps the old scroll otherwise).
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [shown.pathname]);
  return shown;
}

const Loading = () => <div className="app"><div className="page"><div className="spinner" style={{ marginTop: '40vh' }} /></div></div>;

export default function App() {
  const identity = useIdentity();
  const language = useLanguage();
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  useEffect(() => {
    if (!identity.ready || !identity.user) return;
    const retry = () => { void syncHistory(); void syncWellness(); };
    retry();
    const resume = () => { if (document.visibilityState === 'visible') retry(); };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', retry);
    return () => {
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', retry);
    };
  }, [identity.ready, identity.user?.id]);
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 1500));
    const connection = (navigator as { connection?: { saveData?: boolean } }).connection;
    if (!connection?.saveData) idle(() => { for (const path of ORDER) void warm(path); });
  }, []);
  // The landing page does not depend on the account, so it never waits for one.
  if (!identity.ready && location.pathname !== '/') return <Loading />;
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Suspense fallback={<Loading />}><Views key={`${identity.user?.id ?? 'guest'}:${language}`} /></Suspense>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

function Views() {
  return <Routes location={useShown()}>
    <Route path="/" element={<Landing />} />
    <Route path="/auth" element={<Auth />} />
    <Route path="/auth/callback" element={<Auth />} />
    <Route element={<Shell />}>
      {Object.entries(VIEWS).map(([path, View]) => <Route key={path} path={path} element={<View />} />)}
      <Route path="/recovery" element={<Navigate to="/vitals" replace />} />
    </Route>
    <Route path="/train/:id" element={<Session />} />
    <Route path="/consent" element={<Consent />} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>;
}
