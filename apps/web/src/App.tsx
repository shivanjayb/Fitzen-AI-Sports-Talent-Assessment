import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react';
import { BrowserRouter, matchPath, Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { useIdentity } from './lib/supabase';
import { useLanguage } from './app/language';
import { transition, type Move } from './app/motion';

// Assessments work locally. Optional accounts sync profiles and reports; video stays on-device.

/** A lazy page that renders straight away once its code is here, so a preloaded page never flashes a spinner. */
function page(load: () => Promise<{ default: ComponentType }>) {
  let Ready: ComponentType | undefined, pending: Promise<{ default: ComponentType }> | undefined;
  const get = () => pending ??= load().then((m) => { Ready = m.default; return m; }, (e) => { pending = undefined; throw e; });
  const Later = lazy(get);
  return Object.assign(() => Ready ? <Ready /> : <Later />, { get, here: () => !!Ready });
}

const Shell = page(() => import('./x/XShell'));
const Home = page(() => import('./app/Home'));
const Search = page(() => import('./app/Home').then((m) => ({ default: () => <m.default search /> })));
const Auth = page(() => import('./x/XAuth'));
/** Pages with their own frame. */
const BARE = {
  '/': page(() => import('./x/XLanding')), '/auth': Auth, '/auth/callback': Auth,
  '/train/:id': page(() => import('./app/Session')), '/consent': page(() => import('./app/Consent')),
};
/** Pages inside the app shell. */
const FRAMED = {
  '/home': page(() => import('./x/Home')), '/train': page(() => import('./x/Train')), '/reports': page(() => import('./x/Reports')),
  '/vitals': page(() => import('./x/Vitals')), '/compete': page(() => import('./app/Compete')),
  '/sleep': page(() => import('./x/Sleep')), '/body': page(() => import('./x/Body')), '/nutrition': page(() => import('./x/Nutrition')),
  '/journal': page(() => import('./x/Journal')), '/blood-records': page(() => import('./x/Labs')), '/profile': page(() => import('./x/Profile')),
  '/integrations': page(() => import('./x/Integrations')), '/privacy': page(() => import('./x/Privacy')),
  '/app': Home, '/search': Search, '/exercise/:id': page(() => import('./app/Exercise')),
  '/progress': page(() => import('./app/Progress')), '/messages': page(() => import('./app/Messages')), '/history': page(() => import('./app/History')),
  '/validation': page(() => import('./app/Validation')), '/guided': page(() => import('./app/Guided')), '/results/:id': page(() => import('./app/Results')),
  '/coach': page(() => import('./app/Coach')), '/admin': page(() => import('./app/Admin')), '/dashboard-old': page(() => import('./app/Dashboard')),
};
const find = (pages: Record<string, ReturnType<typeof page>>, path: string) => Object.entries(pages).find(([p]) => matchPath(p, path))?.[1];
/** The code a path needs. */
const needs = (path: string) => { const bare = find(BARE, path), framed = find(FRAMED, path); return bare ? [bare] : framed ? [Shell, framed] : []; };
const fetchPage = (path: string) => Promise.all(needs(path).map((p) => p.get()));
const quiet = () => {};
void fetchPage(location.pathname).catch(quiet); // alongside React, not after it

/** Where a page sits, so moving right in the navigation slides right. */
const ORDER = ['/', '/home', '/train', '/reports', '/vitals', '/body', '/nutrition', '/journal', '/sleep', '/blood-records', '/integrations', '/compete', '/profile'];
const DEEP = /^\/(exercise|results|train)\/./;
function moveOf(from: string, to: string, back: boolean): Move {
  if (back) return 'back';
  if (DEEP.test(to)) return 'open';
  if (DEEP.test(from)) return 'back';
  const a = ORDER.indexOf(from), b = ORDER.indexOf(to);
  return a >= 0 && b >= 0 && b < a ? 'back' : 'forward';
}

history.scrollRestoration = 'manual'; // the old page is still up when the browser would restore; Pages does it instead
const step = () => (history.state as { idx?: number } | null)?.idx ?? 0;

const Loading = () => <div className="app"><div className="page"><div className="spinner" style={{ marginTop: '40vh' }} /></div></div>;

/** Shows the page for the current URL: the old page stays until the new one is ready, then they change over. */
function Pages({ language, user }: { language: string; user: string }) {
  const location = useLocation(), pop = useNavigationType() === 'POP';
  const [shown, setShown] = useState(location);
  const [waiting, setWaiting] = useState(false);
  const swiped = useRef(false), pending = useRef(false), at = useRef(step()), tops = useRef(new Map<string, number>());
  pending.current = shown.pathname !== location.pathname;
  // Same page, new query or state (filters, search): nothing to change over.
  const view = shown.pathname === location.pathname ? location : shown;

  useEffect(() => {
    const onPop = (e: PopStateEvent) => { swiped.current = (e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition === true; };
    window.addEventListener('popstate', onPop, true); // before the router's own listener
    // While a page loads, clicking its link again must not add a second history entry.
    const again = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[href]');
      if (pending.current && a?.href === window.location.href) e.preventDefault();
    };
    document.addEventListener('click', again, true);
    // Fetch a page's code as soon as someone reaches for its link.
    const reach = (e: Event) => {
      const a = (e.target as Element).closest?.('a[href^="/"]');
      if (a) void fetchPage(new URL((a as HTMLAnchorElement).href).pathname).catch(quiet);
    };
    const on = ['pointerover', 'pointerdown', 'focusin'] as const;
    on.forEach((t) => document.addEventListener(t, reach, { passive: true }));
    // The main tabs, once the first page has settled.
    const timer = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData ? 0 : window.setTimeout(() => {
      for (const p of ['/home', '/train', '/reports', '/vitals', '/exercise/x', '/compete']) void fetchPage(p).catch(quiet);
    }, 4000);
    return () => { window.removeEventListener('popstate', onPop, true); document.removeEventListener('click', again, true); on.forEach((t) => document.removeEventListener(t, reach)); clearTimeout(timer); };
  }, []);

  // Back and Forward return to where the page was left; anything else starts at the top.
  useLayoutEffect(() => { window.scrollTo({ top: (pop && tops.current.get(shown.key)) || 0, behavior: 'instant' }); }, [shown.pathname]);

  useEffect(() => {
    if (location.pathname === shown.pathname) { at.current = step(); if (shown !== location) setShown(location); return; }
    let live = true;
    const go = () => {
      if (!live) return;
      const change = () => { setWaiting(false); setShown(location); };
      tops.current.set(shown.key, window.scrollY);
      const back = pop && step() < at.current; at.current = step();
      const swipe = swiped.current; swiped.current = false;
      if (swipe) { change(); return; } // the browser already animated the swipe back
      const move = moveOf(shown.pathname, location.pathname, back);
      if (move === 'open') {
        // The picture that was clicked grows into the page's own picture.
        const art = document.querySelector<HTMLElement>(`:is(.x-train-ex,.training-card,.ex-card):is(:hover,:focus-within,:active) :is(.x-train-art,.art)`);
        const hero = document.querySelector<HTMLElement>('.detail-hero');
        if (art) { if (hero) hero.style.viewTransitionName = 'none'; art.style.viewTransitionName = 'hero'; }
      }
      transition(change, move);
    };
    if (needs(location.pathname).every((p) => p.here())) { go(); return () => { live = false; }; }
    const slow = window.setTimeout(() => live && setWaiting(true), 120);
    fetchPage(location.pathname).then(go, () => {
      // The page's code is gone after a new release: this URL loads fresh. Offline, the error screen explains.
      if (live && navigator.onLine) window.location.reload(); else go();
    }).finally(() => clearTimeout(slow));
    return () => { live = false; clearTimeout(slow); setWaiting(false); };
  }, [location, shown, pop]);

  return <>
    {waiting && <div className="fz-progress" role="status"><span className="sr-only">Loading page</span></div>}
    <Suspense fallback={<Loading />}>
      <Routes key={`${user}:${language}`} location={view}>
        {Object.entries(BARE).map(([path, P]) => <Route key={path} path={path} element={<P />} />)}
        <Route element={<Shell />}>
          {Object.entries(FRAMED).map(([path, P]) => <Route key={path} path={path} element={<P />} />)}
          <Route path="/recovery" element={<Navigate to="/vitals" replace />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  </>;
}

export default function App() {
  const identity = useIdentity();
  const language = useLanguage();
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  useEffect(() => {
    if (!identity.ready || !identity.user) return;
    const retry = () => { // loaded only for signed-in people: the landing page needs none of it
      void import('./app/store').then((m) => m.syncHistory()).catch(quiet);
      void import('./app/wellnessStore').then((m) => m.syncWellness()).catch(quiet);
    };
    retry();
    const resume = () => { if (document.visibilityState === 'visible') retry(); };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', retry);
    return () => {
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', retry);
    };
  }, [identity.ready, identity.user?.id]);
  // The landing page does not depend on the account, so it never waits for one.
  if (!identity.ready && location.pathname !== '/') return <Loading />;
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Pages language={language} user={identity.user?.id ?? 'guest'} />
      </BrowserRouter>
    </ErrorBoundary>
  );
}
