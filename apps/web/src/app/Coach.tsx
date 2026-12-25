import { transition } from './motion';
import { GlassSwitch, GlassSegmented } from '@zakisheriff/liquid-glass';
import { GlassRow, ConfirmAction, RouteAction, Action, Field } from '../Controls';
import { t } from './language';
/**
 * Coach portal: apply to coach, run squads (invite code), read each athlete's full session reports with a
 * genuine / needs review / suspect verdict and its evidence, and manage API keys. Data rules: migration 005.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { exerciseById, responseProfile, type SessionReport } from '@fitzen/engines';
import { getAccount, isCoach, isTemporaryCoach, publicApi, supabase, useUser, type Account } from '../lib/supabase';
import { EXERCISES } from '@fitzen/engines';
import { measureOf, type SavedSession, type Verdict } from './store';
import { PageHeader } from './Shell';

interface Squad { id: string; name: string; invite_code: string }
interface Athlete { athlete: string; display_name: string; minor: boolean; visible: boolean; sessions_30d: number; avg_form: number | null; genuine: number; review: number; suspect: number; last_at: string | null }
export interface Row { id: string; exercise_id: string; source: 'camera' | 'video'; started_at: string; verdict: Verdict; form_score: number; data: SavedSession }
interface Key { id: string; name: string; prefix: string; created_at: string; last_used_at: string | null; revoked_at: string | null }

const errText = (e: unknown) => (e as { message?: string })?.message || 'Something went wrong. Check your connection and try again.';
export const VERDICT: Record<Verdict, { label: string; cls: string }> = {
  genuine: { label: 'Genuine', cls: 'z-good' }, review: { label: 'Needs review', cls: 'z-ok' }, suspect: { label: 'Suspect', cls: 'z-bad' },
};
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

export default function Coach() {
  const user = useUser();
  const [acct, setAcct] = useState<Account | null | undefined>(undefined);
  const [err, setErr] = useState('');
  useEffect(() => { let live = true; void getAccount().then((a) => live && setAcct(a), (e) => live && setErr(errText(e))); return () => { live = false; }; }, [user?.id]);

  const head = <PageHeader kicker={t("Coaches")} title={t("Coach portal")} back />;
  if (!supabase) return <main className="page">{head}<section className="lg-glass fit-panel panel pf-access"><p className="muted">{t("Online accounts are not switched on yet, so the coach portal is unavailable. Athletes can still train on this device.")}</p>
    <RouteAction className="btn primary" to="/home">{t("Home")}</RouteAction></section></main>;
  if (!user) return <main className="page">{head}<section className="lg-glass fit-panel panel"><p style={{ marginTop: 0 }}>{t("Sign in with your coach account to see your squads.")}</p><RouteAction className="btn primary" to="/auth?next=%2Fcoach">{t("Coach sign-in")}</RouteAction></section></main>;
  if (acct === undefined) return <main className="page">{head}{err ? <p role="alert">{err}</p> : <div className="spinner" aria-label={t("Loading")} />}</main>;
  if (!acct) return <main className="page">{head}<section className="lg-glass fit-panel panel"><p style={{ marginTop: 0 }}>{t("Create your account details first (name and birth year).")}</p><RouteAction className="btn primary" to="/profile#account">{t("Finish my account")}</RouteAction></section></main>;
  // `role` comes from migration 005; without it the portal's tables and functions don't exist yet.
  if (acct.role === undefined) return <main className="page">{head}<section className="lg-glass fit-panel panel"><b>{t("Coach accounts are being switched on")}</b><p className="muted" style={{ marginBottom: 0 }}>{t("Squads, athlete reports and API keys open here as soon as Fitzen's account database is updated. Training, results and leaderboards work as normal.")}</p></section></main>;
  const refresh = () => void getAccount().then(setAcct, (e) => setErr(errText(e)));
  return <main className="page" style={{ maxWidth: 980 }}>{head}
    {isTemporaryCoach(acct) && <div className="fz-banner" role="status"><b>{t('Temporary coach account.')}</b> {t('You have coach access until')} {day(acct.coach_trial_until ?? null)}. {t('Athletes see you marked as a temporary coach. Apply below to keep access.')}</div>}
    {isCoach(acct) ? <><p className="row" style={{ gap: 8, flexWrap: 'wrap' }}><RouteAction className="btn primary" to="/messages">{t('Messages and requests')}</RouteAction></p>{!isTemporaryCoach(acct) && <Listing key={user.id} id={user.id}/>}<Talent /><Squads />{!isTemporaryCoach(acct) && <ApiKeys />}{isTemporaryCoach(acct) && <Apply />}</>
      : <><Trial used={!!acct.coach_trial_until} done={refresh} /><Apply /></>}
  </main>;
}

/** One-time 14-day coach access for any adult, so the portal can be tried and shown without waiting for approval. */
function Trial({ used, done }: { used: boolean; done: () => void }) {
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  return (
    <section className="lg-glass fit-panel panel" style={{ display: 'grid', gap: 10, marginBottom: 14 }}>
      <b>{t('Try the coach portal now')}</b>
      <p className="muted" style={{ margin: 0 }}>{t(used ? 'Your temporary coach access has ended. Apply below for a permanent coach account.' : 'Get temporary coach access for 14 days: see the talent boards, invite athletes, answer their requests and chat. You are shown as a temporary coach. Coaches must be 18+.')}</p>
      {msg && <p role="alert" style={{ margin: 0 }}>{msg}</p>}
      {!used && <Action className="btn primary" style={{ justifySelf: 'start' }} disabled={busy} onClick={() => { setBusy(true); setMsg(''); void supabase!.rpc('start_coach_trial').then(({ error }) => { setBusy(false); if (error) setMsg(errText(error)); else done(); }); }}>{t(busy ? 'Starting…' : 'Start temporary coach access')}</Action>}
    </section>
  );
}

interface TalentRow { rank: number; athlete: string; display_name: string; value: number; form_score: number; metric: 'reps' | 'holdSec' | 'jumpHeightCm'; city: string | null; state: string | null }
interface Leader { exercise_id: string; athlete: string; display_name: string; value: number; form_score: number; metric: TalentRow['metric']; athletes: number }
const UNITS = { reps: 'reps', holdSec: 's', jumpHeightCm: 'cm' } as const;
const amount = (v: number, m: TalentRow['metric']) => `${v.toFixed(m === 'reps' ? 0 : 1)} ${UNITS[m]}`;

/** Public results across every exercise: who leads each one, the full board for one exercise, and a request to connect. */
function Talent() {
  const [leaders, setLeaders] = useState<Leader[] | null>(null);
  const [ex, setEx] = useState('');
  const [sort, setSort] = useState<'value' | 'form'>('value');
  const [rows, setRows] = useState<TalentRow[] | null>(null);
  const [msg, setMsg] = useState('');
  const [sent, setSent] = useState<Set<string>>(new Set());
  useEffect(() => { void supabase!.rpc('coach_leaders').then(({ data, error }) => { if (error) { setMsg(errText(error)); setLeaders([]); return; } setLeaders(data as Leader[]); setEx((cur) => cur || (data as Leader[])[0]?.exercise_id || 'bodyweight-squat'); }); }, []);
  useEffect(() => { if (!ex) return; setRows(null); void supabase!.rpc('coach_board', { exercise: ex, sort, lim: 50 }).then(({ data, error }) => error ? setMsg(errText(error)) : setRows((data as TalentRow[]).map((r) => ({ ...r, rank: Number(r.rank) })))); }, [ex, sort]);
  const invite = (r: { athlete: string; display_name: string }, exercise: string) => {
    const note = `Hello, I am a coach on Fitzen. I saw your ${exerciseById(exercise)?.name ?? exercise} result and would like to help you improve.`;
    void supabase!.rpc('invite_athlete', { athlete: r.athlete, note, exercise }).then(({ error }) => { if (error) setMsg(errText(error)); else { setSent((s) => new Set(s).add(r.athlete)); setMsg(`Request sent to ${r.display_name}. They appear in Messages once they accept.`); } });
  };
  const Ask = ({ r, exercise }: { r: { athlete: string; display_name: string }; exercise: string }) => <Action className="btn glass press" disabled={sent.has(r.athlete)} onClick={() => invite(r, exercise)}>{t(sent.has(r.athlete) ? 'Requested' : 'Message')}</Action>;
  return (<>
    <h2 className="section-title">{t('Talent boards')}</h2>
    <p className="muted" style={{ marginTop: 0 }}>{t('Athletes who chose to appear on public boards. Under-18s show as initials and only after a parent confirmed. “Message” sends a request; you can chat and see their reports once they accept.')}</p>
    {msg && <p role="status">{msg}</p>}
    <section className="lg-glass fit-panel panel" style={{ overflowX: 'auto' }}>
      <b>{t('Leader of each exercise')}</b>
      {leaders === null ? <div className="spinner" aria-label={t('Loading')} /> : leaders.length === 0 ? <p className="muted" style={{ marginBottom: 0 }}>{t('No public results yet. Boards fill as athletes record sessions while signed in with public boards on.')}</p> : (
        <table className="data num" style={{ marginTop: 8 }}><thead><tr><th>{t('Exercise')}</th><th>{t('Leader')}</th><th>{t('Best')}</th><th>{t('Form')}</th><th>{t('Athletes')}</th><th /></tr></thead>
          <tbody>{leaders.map((l) => <tr key={l.exercise_id}>
            <td data-label={t('Exercise')} style={{ fontFamily: 'var(--font)' }}>
              <Action className="x-text-button" onClick={() => setEx(l.exercise_id)}>{exerciseById(l.exercise_id)?.name ?? l.exercise_id}</Action>
            </td>
            <td data-label={t('Leader')} style={{ fontFamily: 'var(--font)' }}>{l.display_name}</td>
            <td data-label={t('Best')}>{amount(l.value, l.metric)}</td>
            <td data-label={t('Form')}>{l.form_score}</td>
            <td data-label={t('Athletes')}>{Number(l.athletes)}</td>
            <td><Ask r={l} exercise={l.exercise_id} /></td>
          </tr>)}</tbody></table>)}
    </section>
    <section className="lg-glass fit-panel panel" style={{ marginTop: 12, display: 'grid', gap: 12 }}>
      <div className="row" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label className="field" style={{ flex: '1 1 220px' }}><span>{t('Exercise')}</span><select value={ex} onChange={(e) => setEx(e.target.value)}>{EXERCISES.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <GlassSegmented aria-label={t('Rank by')} options={['Performance','Accuracy']} value={sort === 'value' ? 0 : 1} onChange={i => transition(() => setSort(i === 0 ? 'value' : 'form'))} />
      </div>
      {rows === null ? <div className="spinner" aria-label={t('Loading')} /> : rows.length === 0 ? <p className="muted" style={{ margin: 0 }}>{t('No public results for this exercise yet.')}</p> : (
        <div className="rows">{rows.map((r) => <div key={r.athlete} className="session-row" style={{ alignItems: 'center' }}>
          <span style={{ minWidth: 0 }}><b><span className="num">{r.rank}.</span> {r.display_name}</b><small>{[r.city, r.state].filter(Boolean).join(', ') || t('Location not shared')} · {t('form')} {r.form_score}/100</small></span>
          <span className="row" style={{ gap: 10 }}><b className="num">{amount(r.value, r.metric)}</b><Ask r={r} exercise={ex} /></span>
        </div>)}</div>)}
    </section>
  </>);
}

function Apply() {
  const [status, setStatus] = useState<string | null | undefined>(undefined);
  const [org, setOrg] = useState(''); const [note, setNote] = useState('');
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { void supabase!.from('coach_requests').select('status').maybeSingle().then(({ data }) => setStatus((data as { status: string } | null)?.status ?? null)); }, []);
  if (status === undefined) return <div className="spinner" aria-label={t("Loading")} />;
  if (status === 'pending') return <section className="lg-glass fit-panel panel"><b>{t("Application received")}</b><p className="muted" style={{ marginBottom: 0 }}>{t("An admin will review it. Come back here once you're approved to create squads.")}</p></section>;
  return (
    <form className="lg-glass fit-panel panel" style={{ display: 'grid', gap: 12 }} onSubmit={(e) => {
      e.preventDefault(); setBusy(true); setMsg('');
      void supabase!.rpc('request_coach', { organisation: org, note }).then(({ data, error }) => {
        if (error) setMsg(errText(error)); else setStatus(data as string);
        setBusy(false);
      });
    }}>
      <b>Apply to coach{status === 'rejected' ? ' again' : ''}</b>
      <p className="muted" style={{ margin: 0 }}>{t("Coaches create squads, see their athletes' full reports and whether each session looks genuine. An admin approves every coach. Coaches must be 18+.")}</p>
      {status === 'rejected' && <p role="status" style={{ margin: 0 }}>{t("Your last application was not approved. You can add more detail and apply again.")}</p>}
      <div className="field"><Field label={t("School, club or academy")} required minLength={2} maxLength={80} value={org} onChange={(e) => setOrg(e.target.value)} /></div>
      <label className="field"><span>{t("Anything that helps us verify you (optional)")}</span><textarea maxLength={400} rows={3} value={note} placeholder={t("e.g. NIS certificate number, school staff ID")} onChange={(e) => setNote(e.target.value)} /></label>
      {msg && <p role="alert" style={{ margin: 0 }}>{msg}</p>}
      <Action className="btn primary" disabled={busy || org.trim().length < 2}>{t("Send application")}</Action>
    </form>
  );
}

function Squads() {
  const [squads, setSquads] = useState<Squad[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [name, setName] = useState(''); const [msg, setMsg] = useState('');
  const load = async () => {
    const { data: me } = await supabase!.auth.getUser();
    const { data, error } = await supabase!.from('groups').select('id, name, invite_code').eq('kind', 'squad').eq('owner', me.user!.id).order('created_at');
    if (error) { setMsg(errText(error)); return; }
    setSquads(data as Squad[]);
    setSel((cur) => cur ?? (data as Squad[])[0]?.id ?? null);
  };
  useEffect(() => { void load(); }, []);
  const squad = squads?.find((s) => s.id === sel);
  return (<>
    <h2 className="section-title">{t("Squads")}</h2>
    {squads === null ? <div className="spinner" aria-label={t("Loading squads")} /> : (
      <>
        {squads.length > 0 && <div className="chips">{squads.map((s) => <Action key={s.id} className={`chip ${s.id === sel ? 'on' : ''}`} onClick={() => setSel(s.id)}>{s.name}</Action>)}</div>}
        <form className="row" style={{ gap: 8, marginTop: 10, alignItems: 'flex-end' }} onSubmit={(e) => { e.preventDefault(); void supabase!.from('groups').insert({ name: name.trim(), kind: 'squad' }).select('id').single().then(({ data, error }) => {
          if (error) { setMsg(errText(error)); return; }
          setName(''); setSel((data as { id: string }).id); void load();
        }); }}>
          <div className="field" style={{ flex: 1 }}><Field label={t("New squad")} required maxLength={40} value={name} placeholder={t("e.g. U16 Sprint Squad")} onChange={(e) => setName(e.target.value)} /></div>
          <Action className="btn glass press" disabled={!name.trim()}>{t("Create")}</Action>
        </form>
      </>
    )}
    {msg && <p role="alert">{msg}</p>}
    {squads?.length === 0 && <p className="muted">Create a squad, then share its invite code. Athletes join from Compete → Invite code. Joining is their consent to share full reports with you; under-18s appear only after a parent confirms, and always as initials.</p>}
    {squad && <Roster key={squad.id} squad={squad} />}
  </>);
}

function Roster({ squad }: { squad: Squad }) {
  const [rows, setRows] = useState<Athlete[] | null>(null);
  const [open, setOpen] = useState<Athlete | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { void supabase!.rpc('squad_athletes', { g: squad.id }).then(({ data, error }) => error ? setErr(errText(error)) : setRows(data as Athlete[])); }, [squad.id]);
  const n = rows?.length ?? 0;
  const suspect = rows?.reduce((p, r) => p + Number(r.suspect), 0) ?? 0;
  const active = rows?.filter((r) => Number(r.sessions_30d) > 0).length ?? 0;
  return (<>
    <section className="lg-glass fit-panel panel" style={{ marginTop: 12 }}>
      <div className="row between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div><b>{squad.name}</b><div className="muted" style={{ fontSize: '.85rem' }}>{t("Invite code")} <b className="num" style={{ letterSpacing: '.08em' }}>{squad.invite_code}</b></div></div>
        <Action className="btn glass press" onClick={() => void navigator.clipboard?.writeText(`Join my Fitzen squad "${squad.name}" with code ${squad.invite_code}: ${location.origin}/compete`)}>{t("Copy invite")}</Action>
      </div>
      <div className="kv" style={{ marginTop: 12, gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        <div><span>{t("Athletes")}</span><b className="num">{n}</b></div>
        <div><span>{t("Active")}</span><b className="num">{active}</b><small>{t("last 30 days")}</small></div>
        <div><span>{t("Suspect")}</span><b className="num" style={suspect ? { color: 'var(--bad)' } : { color: 'var(--text)' }}>{suspect}</b><small>{t("sessions")}</small></div>
      </div>
    </section>
    {err && <p role="alert">{err}</p>}
    {rows === null && !err ? <div className="spinner" aria-label={t("Loading athletes")} /> : (
      <div className="rows" style={{ marginTop: 10 }}>
        {rows?.map((r) => (
          <GlassRow key={r.athlete} className="session-row" style={{ width: '100%', textAlign: 'left' }} disabled={!r.visible} onClick={() => setOpen(r)}>
            <span style={{ minWidth: 0 }}><b>{r.display_name}</b>
              <small>{r.visible ? `${r.sessions_30d} sessions (30 d) · avg form ${r.avg_form ?? '—'} · last ${day(r.last_at)}` : 'Under 18: waiting for a parent to confirm sharing'}</small></span>
            {r.visible && <span className="num" style={{ fontSize: '.8rem', whiteSpace: 'nowrap' }}><span className="z-good">{r.genuine}✓</span> <span className="z-ok">{r.review}?</span> <span className="z-bad">{r.suspect}✗</span></span>}
          </GlassRow>
        ))}
        {rows?.length === 0 && <p className="muted">{t("No athletes yet. Share the invite code.")}</p>}
      </div>
    )}
    {open && <AthleteReports squad={squad.id} athlete={open} close={() => setOpen(null)} />}
  </>);
}

function AthleteReports({ squad, athlete, close }: { squad: string; athlete: Athlete; close: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { void supabase!.rpc('athlete_sessions', { g: squad, athlete: athlete.athlete, lim: 100 }).then(({ data, error }) => error ? setErr(errText(error)) : setRows(data as Row[])); }, [squad, athlete.athlete]);
  const resp = rows ? responseProfile(rows.filter((r) => r.verdict !== 'suspect').map((r) => r.data.report)) : [];
  return (
    <section className="lg-glass fit-panel panel" style={{ marginTop: 12 }} aria-label={`${athlete.display_name} reports`}>
      <div className="row between"><b>{athlete.display_name}</b><Action className="btn glass press" onClick={close}>{t("Close")}</Action></div>
      {err && <p role="alert">{err}</p>}
      {resp.length > 0 && <p className="muted" style={{ fontSize: '.85rem' }}>Responding best to {resp.filter((x) => x.response === 'responding').map((x) => x.name).join(', ') || 'nothing yet'}{resp.some((x) => x.response === 'declining') ? ` · dropping on ${resp.filter((x) => x.response === 'declining').map((x) => x.name).join(', ')}` : ''}.</p>}
      {rows === null && !err ? <div className="spinner" aria-label={t("Loading reports")} /> : rows?.length === 0 ? <p className="muted">{t("No synced sessions yet.")}</p> : (
        <div className="rows">{rows?.map((r) => <Report key={r.id} row={r} />)}</div>
      )}
    </section>
  );
}

export function Report({ row }: { row: Row }) {
  const s = row.data, r: SessionReport = s.report;
  const m = measureOf(r), v = VERDICT[row.verdict];
  const evidence = [
    ...(s.integrity?.flags ?? []).map((f) => `Physics: ${f.message}`),
    ...(s.forensics?.flags ?? []).filter((f) => f.severity !== 'info').map((f) => `Video file: ${f.message}`),
    ...(r.mismatched ?? []).slice(0, 3).map((x) => `Wrong movement: ${x.reason}`),
    ...(r.trackedPct < 60 ? [`Body tracked only ${Math.round(r.trackedPct)} % of the time`] : []),
    ...(r.assessmentStatus === 'insufficient-evidence' ? ['Not enough clear movement to assess'] : []),
  ];
  return (
    <details className="session-row" style={{ display: 'block' }}>
      <summary style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer', listStyle: 'none' }}>
        <span style={{ minWidth: 0, flex: 1 }}><b>{exerciseById(row.exercise_id)?.name ?? r.name}</b>
          <small>{day(row.started_at)} · {row.source} · {m ? `${Number(m.value.toFixed(m.unit === 'reps' ? 0 : 1))} ${m.unit}` : 'no headline'} · form {row.form_score}</small></span>
        <span className={`tag ${v.cls}`}>{v.label}</span>
      </summary>
      <div style={{ padding: '8px 0 4px', fontSize: '.85rem' }}>
        {evidence.length ? <ul style={{ margin: 0, paddingLeft: 18 }}>{evidence.map((x, i) => <li key={i}>{x}</li>)}</ul> : <p className="muted" style={{ margin: 0 }}>No integrity, video-file or movement flags. Tracked {Math.round(r.trackedPct)} % of frames.</p>}
        {s.integrity && <p className="faint" style={{ margin: '6px 0 0' }}>Physics plausibility {s.integrity.score}/100 ({s.integrity.verdict}).</p>}
        {r.insights.slice(0, 2).map((x, i) => <p key={i} style={{ margin: '6px 0 0' }}><b>{x.title}.</b> <span className="muted">{x.detail}</span></p>)}
        <p className="faint" style={{ margin: '6px 0 0' }}>{t("Verdicts are screening signals from the athlete's device, not proof. Watch the athlete live before acting on a suspect result.")}</p>
      </div>
    </details>
  );
}

function ApiKeys() {
  const [keys, setKeys] = useState<Key[] | null>(null);
  const [name, setName] = useState(''); const [fresh, setFresh] = useState(''); const [msg, setMsg] = useState('');
  const load = () => void supabase!.from('api_keys').select('id, name, prefix, created_at, last_used_at, revoked_at').order('created_at', { ascending: false }).then(({ data, error }) => error ? setMsg(errText(error)) : setKeys(data as Key[]));
  useEffect(load, []);
  const curl = `curl -X POST '${publicApi.url}/rest/v1/rpc/api_squad_report' \\\n  -H 'apikey: ${publicApi.key}' -H 'Content-Type: application/json' \\\n  -d '{"api_key": "${fresh || 'fz_…'}"}'`;
  return (<>
    <h2 className="section-title">API keys<small>{t("for your own tools")}</small></h2>
    <section className="lg-glass fit-panel panel" style={{ display: 'grid', gap: 12 }}>
      <form className="row" style={{ gap: 8, alignItems: 'flex-end' }} onSubmit={(e) => { e.preventDefault(); setMsg(''); void supabase!.rpc('create_api_key', { name: name.trim() }).then(({ data, error }) => {
        if (error) { setMsg(errText(error)); return; }
        setFresh(data as string); setName(''); load();
      }); }}>
        <div className="field" style={{ flex: 1 }}><Field label={t("Key name")} required maxLength={40} value={name} placeholder={t("e.g. Squad sheet")} onChange={(e) => setName(e.target.value)} /></div>
        <Action className="btn primary" disabled={!name.trim()}>{t("Create key")}</Action>
      </form>
      {fresh && <div role="status"><b>{t("Copy this key now. It won't be shown again.")}</b><div className="row" style={{ gap: 8, marginTop: 6 }}><code className="num" style={{ overflowWrap: 'anywhere', flex: 1 }}>{fresh}</code><Action className="btn glass press" onClick={() => void navigator.clipboard?.writeText(fresh)}>{t("Copy")}</Action></div></div>}
      {msg && <p role="alert" style={{ margin: 0 }}>{msg}</p>}
      <div className="rows">
        {keys?.map((k) => (
          <div key={k.id} className="session-row">
            <span style={{ minWidth: 0, flex: 1 }}><b>{k.name}</b><small className="num">{k.prefix}… · created {day(k.created_at)} · last used {day(k.last_used_at)}</small></span>
            {k.revoked_at ? <span className="tag">{t("Revoked")}</span> : <ConfirmAction className="btn danger" message={`Revoke "${k.name}"? Tools using it stop working.`} onConfirm={() => { void supabase!.rpc('revoke_api_key', { key_id: k.id }).then(load); }}>{t("Revoke")}</ConfirmAction>}
          </div>
        ))}
      </div>
      <details><summary className="muted" style={{ cursor: 'pointer' }}>{t("How to use a key")}</summary>
        <pre style={{ whiteSpace: 'pre-wrap', fontSize: '.78rem', overflowWrap: 'anywhere' }}>{curl}</pre>
        <p className="faint" style={{ fontSize: '.8rem' }}>{t("Returns your squads, athletes (minors as initials, only after parent consent) and their last 90 days of sessions with verdicts. Keep keys secret: anyone with a key can read this data until you revoke it.")}</p>
      </details>
    </section>
  </>);
}

function Listing({id}:{id:string}) {
  const [entry,setEntry]=useState({expertise:'',rate_inr:0,billing_unit:'session',athletes_coached:null as number|null,listed:false});
  const [ready,setReady]=useState(false);
  const [status,setStatus]=useState('');
  useEffect(()=>{
    let active=true;
    void supabase!.from('coach_offers').select('expertise,rate_inr,billing_unit,athletes_coached,listed').eq('coach_id',id).maybeSingle()
      .then(({data,error})=>{if(active && !error){if(data)setEntry(data);setReady(true)}});
    return ()=>{active=false};
  },[id]);
  if(!ready)return null;
  return <form className="lg-glass fit-panel panel" onSubmit={async e=>{
    e.preventDefault();
    const {error}=await supabase!.from('coach_offers').upsert({...entry,coach_id:id});
    setStatus(error?'Could not update your listing.':'Listing saved.');
  }}>
    <h2>Coaching rates</h2>
    <div className="field"><Field label="Expertise" required maxLength={160} value={entry.expertise} onChange={e=>setEntry({...entry,expertise:e.target.value})}/></div>
    <label className="field">Fee in rupees<input required type="number" min={0} max={100000} value={entry.rate_inr} onChange={e=>setEntry({...entry,rate_inr:Number(e.target.value)})}/></label>
    <label className="field">Charge per<select value={entry.billing_unit} onChange={e=>setEntry({...entry,billing_unit:e.target.value})}><option>session</option><option>minute</option></select></label>
    <label className="field">Athletes coached (optional)<input type="number" min={0} max={1000000} value={entry.athletes_coached??''} onChange={e=>setEntry({...entry,athletes_coached:e.target.value===''?null:Number(e.target.value)})}/></label>
    <label><GlassSwitch checked={entry.listed} onChange={checked=>setEntry({...entry,listed:checked})}/> Show to signed-in athletes</label>
    <p>These are published rates only. Fitzen does not collect payment.</p>
    <Action className="btn primary">Save listing</Action><p role="status">{status}</p>
  </form>;
}
