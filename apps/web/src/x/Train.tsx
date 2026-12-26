import scene from './art/gym.webp';
import { RouteAction, Action } from '../Controls';
import { GlassSegmented, GlassInput } from '@zakisheriff/liquid-glass';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CATEGORIES, EXERCISES, standardReps, type ExerciseDef } from '@fitzen/engines';
import { Athlete, ExerciseArt } from '../app/Figure';
import { setPendingVideo } from '../app/pendingVideo';
import { getHistory, isEligibleSession, measureOf } from '../app/store';
import { transition } from '../app/motion';
import { Card, CardHead, Icon, PageHead, Stat } from './ui';

const PAGE_SIZE = 8;
const LEAD = EXERCISES.find((e) => e.id === 'goblet-squat')!;
const MODE = { reps: 'Reps', hold: 'Hold', event: 'Power' } as const;
const catLabel = (id: string) => CATEGORIES.find((c) => c.id === id)?.label ?? id;

/** Latest measured number per exercise, read once for the whole grid. */
function latestByExercise() {
  const out = new Map<string, string>();
  for (const s of getHistory()) {
    if (out.has(s.report.exerciseId) || !isEligibleSession(s)) continue;
    const m = measureOf(s.report);
    const v = m?.metric === 'reps' ? standardReps(s.report) : m?.value;
    if (m && v != null) out.set(s.report.exerciseId, `${Number(v.toFixed(1))} ${m.unit}`);
  }
  return out;
}

function ExCard({ ex, latest }: { ex: ExerciseDef; latest?: string }) {
  const [play, setPlay] = useState(false);
  const on = () => setPlay(true), off = () => setPlay(false);
  return <article className="x-card x-tile x-train-ex" onMouseEnter={on} onMouseLeave={off} onFocus={on} onBlur={off}>
    <Link to={`/exercise/${ex.id}`} className="x-train-ex-link">
      <div className="x-train-art"><ExerciseArt def={ex} frame={play ? 'key' : 'start'} play={play} w={480} h={360} /></div>
      <h3>{ex.name}</h3>
      <span className="x-caption">{catLabel(ex.category)} · {MODE[ex.mode]}{ex.mode === 'hold' ? ` ${ex.hold?.targetSec ?? 30} s` : ''}</span>
    </Link>
    <div className="x-train-ex-foot">
      <span className="x-caption">{latest ? `Latest ${latest}` : 'No assessment yet'}</span>
      <RouteAction to={`/train/${ex.id}?src=demo`} className="x-chip x-train-demo" aria-label={`Watch a demo of ${ex.name}`}><Icon name="play" size={11} />Demo</RouteAction>
    </div>
  </article>;
}

export default function Train() {
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const file = useRef<HTMLInputElement>(null);
  const uploadCard = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [clipFor, setClipFor] = useState(EXERCISES[0]!.id);
  const upload = params.get('upload') === '1';
  const [sessionMode, setSessionMode] = useState(upload ? 1 : 0);
  useEffect(() => {
    if (!upload) return;
    setSessionMode(1);
    const frame = requestAnimationFrame(() => uploadCard.current?.scrollIntoView({ block: 'center' }));
    return () => cancelAnimationFrame(frame);
  }, [upload]);

  const query = params.get('q') ?? '';
  const mode = params.get('mode') ?? 'all';
  // Search spans the catalogue until a category is explicitly selected.
  const requested = params.get('type');
  const category = requested === 'all' || CATEGORIES.some(c => c.id === requested)
    ? requested : query.trim() || mode !== 'all' ? 'all' : 'gym';
  const limit = Math.max(1, Math.min(Math.ceil(EXERCISES.length / PAGE_SIZE),
    Math.floor(Number(params.get('page'))) || 1)) * PAGE_SIZE;
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (key !== 'page') next.delete('page');
    if (!value || (value === 'all' && key !== 'type')) next.delete(key); else next.set(key, value);
    // Typing filters at once; a chosen filter changes the grid over.
    if (key === 'q') setParams(next, { replace: true }); else transition(() => setParams(next, { replace: true }));
  };
  const needle = query.trim().toLocaleLowerCase();
  const list = EXERCISES.filter((e) => (category === 'all' || e.category === category) && (mode === 'all' || e.mode === mode) &&
    (!needle || [e.name, catLabel(e.category), ...e.muscles, ...e.equipment].some((v) => v.toLocaleLowerCase().includes(needle))));
  const latest = useMemo(latestByExercise, []);
  const filtered = category !== 'gym' || mode !== 'all' || !!query;
  const recent = [...latest].slice(0, 8);

  return <div className="x-train">
    <PageHead photo={scene} title="Train" subtitle={`${EXERCISES.length} movements, measured by your camera.`}>
      <RouteAction to="/reports" className="x-btn ghost small"><Icon name="reports" />Reports</RouteAction>
    </PageHead>

    <div className="fit-session-mode">
      <GlassSegmented aria-label="Session type" options={['Live', 'Video', 'Guided']}
        value={sessionMode} onChange={(i) => transition(() => setSessionMode(i))} size="sm" />
    </div>
    <div className="x-train-hero" data-session={sessionMode}>
      <Card className="x-train-live" look="dusk">
        <Athlete def={LEAD} />
        <CardHead title="Live session" />
        <Stat value={EXERCISES.length} unit="movements" />
        <span className="x-caption">Choose a movement to track your reps. Video stays on this device.</span>
        <div className="x-train-actions">
          <Action className="x-btn small accent" onClick={() => { search.current?.focus(); search.current?.scrollIntoView({ block: 'center' }); }}>Pick a movement</Action>
        </div>
      </Card>

      <section ref={uploadCard} className={`x-card x-tile x-train-upload${upload ? ' is-focus' : ''}`} aria-labelledby="x-train-upload-title">
        <div className="x-card-head"><span className="x-marker" aria-hidden /><h2 id="x-train-upload-title">Analyse a video</h2></div>
        <span className="x-train-glyph" aria-hidden><Icon name="upload" size={22} /></span>
        <p className="x-train-lead">Choose a recorded clip to get the same report offline on this device.</p>
        <div className="x-train-actions">
          <label className="sr-only" htmlFor="x-train-clip">Movement in the clip</label>
          <select id="x-train-clip" className="x-train-select" value={clipFor} onChange={(e) => setClipFor(e.target.value)} autoFocus={upload}>
            {CATEGORIES.map((c) => <optgroup key={c.id} label={c.label}>
              {EXERCISES.filter((e) => e.category === c.id).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </optgroup>)}
          </select>
          <Action className="x-btn small" onClick={() => file.current?.click()}><Icon name="upload" />Choose video</Action>
        </div>
        <input ref={file} type="file" accept="video/*" hidden onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = ''; // picking the same clip again (e.g. after going back) must still fire onChange
          if (f) { setPendingVideo(f); nav(`/train/${clipFor}?src=video`); }
        }} />
      </section>

      <Card tone="night">
        <CardHead title="Guided assessment" />
        <span className="x-train-glyph" aria-hidden><Icon name="flag" size={22} /></span>
        <p className="x-train-lead">Jump, squat, push-up and plank. Four guided tests, with a camera check before each one.</p>
        <div className="x-train-actions">
          <RouteAction to="/guided" className="x-btn small accent">Start assessment</RouteAction>
          <RouteAction to="/validation" className="x-text-button x-train-on-dark">Coach validation</RouteAction>
        </div>
      </Card>
    </div>

    {recent.length > 0 && <section aria-labelledby="fz-recent-title">
      <div className="x-card-head"><span className="x-marker" aria-hidden /><h2 id="fz-recent-title">Pick up where you left off</h2></div>
      <div className="fz-rail">
        {recent.map(([id, v]) => { const e = EXERCISES.find((x) => x.id === id); return e ? <Link key={id} to={`/exercise/${id}`}><b>{e.name}</b><span className="fz-num">{v}</span><small>Latest result · tap to retest</small></Link> : null; })}
      </div>
    </section>}

    <section className="x-train-library" aria-labelledby="x-train-lib-title">
      <div className="x-train-lib-head">
        <div className="x-card-head"><span className="x-marker" aria-hidden /><h2 id="x-train-lib-title">Movement library</h2>
          <span className="x-caption" role="status">· {list.length} {list.length === 1 ? 'movement' : 'movements'}</span></div>
        <div className="fit-search">
          <GlassInput ref={search} aria-label="Search movements" type="search" onClear={() => set('q', '')} value={query} onChange={(e) => set('q', e.target.value)} placeholder="Search movements" title="Search movements, muscles or equipment" />
        </div>
      </div>
      <div className="x-train-chips" role="group" aria-label="Categories">
        {CATEGORIES.map((c) => <Action key={c.id} className="x-chip" aria-pressed={category === c.id} onClick={() => set('type', c.id)}>{c.label}</Action>)}
        <Action className="x-chip" aria-pressed={category === 'all'} onClick={() => set('type', 'all')}>All</Action>
      </div>
      <div className="fit-modes">
        <GlassSegmented aria-label="Measured by" size="sm" options={['All types', MODE.reps, MODE.hold, MODE.event]}
          value={Math.max(0, ['all','reps','hold','event'].indexOf(mode))}
          onChange={i => set('mode', ['all','reps','hold','event'][i]!)} />
        {filtered && <Action className="x-text-button" onClick={() => transition(() => setParams({}, { replace: true }))}>Clear filters</Action>}
      </div>
      {list.length ? <div className="x-train-grid">{list.slice(0, limit).map((e) => <ExCard key={e.id} ex={e} latest={latest.get(e.id)} />)}</div>
        : <Card className="x-train-none"><p className="x-empty">No movement matches. Try another name or clear the filters.</p>
          <Action className="x-btn small" onClick={() => transition(() => setParams({}, { replace: true }))}>Clear filters</Action></Card>}
      {list.length > limit && <div className="fz-more">
        <span role="status">Showing {limit} of {list.length}</span>
        <Action type="button" className="x-btn ghost" onClick={() => set('page', String(limit / PAGE_SIZE + 1))}>
          Show {Math.min(PAGE_SIZE, list.length - limit)} more
        </Action>
      </div>}
    </section>
  </div>;
}
