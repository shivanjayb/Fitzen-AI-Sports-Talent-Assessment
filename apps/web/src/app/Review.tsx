import { Action, RouteAction } from '../Controls';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { assessEvidence, exerciseById } from '@fitzen/engines';
import { supabase, useUser } from '../lib/supabase';
import { getHistory, getProfile, isEligibleSession, measureOf, type SavedSession } from './store';
import { IconSparkle } from './icons';
import { t } from './language';
import './social.css';

const r1 = (x: number | undefined) => (x === undefined || !Number.isFinite(x) ? undefined : Math.round(x * 10) / 10);
/** A session in a few numbers: what a coach would read off the report. No names, no video. */
function brief(s: SavedSession) {
  const r = s.report, m = measureOf(r);
  return {
    date: r.startedAt.slice(0, 10), exercise: r.name, result: m ? `${r1(m.value)} ${m.unit}` : 'not scored', formScore: r.formScore,
    reps: r.reps && { count: r.reps.count, toStandard: r.reps.valid, partial: r.reps.partial, loweringSec: r1(r.reps.avgEccentricSec), liftingSec: r1(r.reps.avgConcentricSec), rangeDeg: r1(r.reps.romMean), velocityLossPct: r1(r.reps.velocityLossPct) },
    hold: r.hold && { bestSec: r1(r.hold.bestSec), targetSec: r.hold.targetSec },
    attempts: r.events?.slice(0, 6).map((e) => ({ jumpCm: r1(e.jumpHeightCm), releaseDeg: r1(e.releaseAngle), quality: Math.round(e.score * 100) })),
  };
}
export function reviewContext(s: SavedSession) {
  const r = s.report, ex = exerciseById(r.exerciseId), ev = assessEvidence(ex, r, s.view), p = getProfile();
  const others = getHistory().filter((x) => x.id !== s.id && isEligibleSession(x)).sort((a, b) => b.report.startedAt.localeCompare(a.report.startedAt));
  const seen = new Set<string>([r.exerciseId]);
  return {
    athlete: { age: p.age, heightCm: p.heightCm, weightKg: p.weightKg },
    current: { ...brief(s), source: s.source, evidence: ev.level, captureProblems: ev.factors.filter((f) => f.status !== 'good').map((f) => `${f.label}: ${f.value}`),
      checks: r.checks.filter((c) => c.samples > 0).map((c) => ({ joint: c.label, when: c.when, target: `${c.good[0]}-${c.good[1]}`, average: r1(c.mean), inRangePct: Math.round(c.pctGood), outOfRangePct: Math.round(c.pctBad), cue: c.cue })),
      leftRightDifferenceDeg: Object.values(r.symmetry).map(r1) },
    previousSameExercise: others.filter((x) => x.report.exerciseId === r.exerciseId).slice(0, 5).map(brief),
    latestOtherExercises: others.filter((x) => !seen.has(x.report.exerciseId) && seen.add(x.report.exerciseId)).slice(0, 6).map(brief),
  };
}

interface Offer { coach_id: string; rate_inr: number; billing_unit: string; expertise: string; athletes_coached: number | null }
interface CoachRow { id: string; display_name: string; organisation: string | null; temporary: boolean }

export default function Review({ session }: { session: SavedSession }) {
  const user = useUser();
  const [coaches, setCoaches] = useState<CoachRow[] | null>(null);
  const [offers,setOffers] = useState<Offer[]>([]);
  const [open, setOpen] = useState(false);
  const [coach, setCoach] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const r = session.report;

  const openCoaches = async () => {
    setOpen(true); setMsg(null);
    if (coaches || !supabase || !user) return;
    const [{ data, error }, listings] = await Promise.all([supabase.rpc('coach_directory'),supabase.from('coach_offers').select('*').eq('listed',true)]);
    setOffers(listings.data ?? []);
    if (error) setMsg({ ok: false, text: 'Could not load coaches. Check your connection and try again.' }); else { setCoaches(data as CoachRow[]); setCoach((data as CoachRow[])[0]?.id ?? ''); }
  };
  const send = async () => {
    setBusy(true); setMsg(null);
    const m = measureOf(r);
    const opening = `${note.trim() || 'Could you review this session?'}\n\n${r.name}, ${new Date(r.startedAt).toLocaleDateString()}: ${m ? `${r1(m.value)} ${m.unit}, ` : ''}form ${r.formScore}/100.`;
    const { error } = await supabase!.rpc('ask_coach', { coach, note: opening, exercise: r.exerciseId });
    setBusy(false);
    setMsg(error ? { ok: false, text: (error.message || 'Could not send the request.').replace(/^./, (c) => c.toUpperCase()) + '.' } : { ok: true, text: 'Request sent. When the coach accepts, you can chat and they can see your session reports.' });
    if (!error) setNote('');
  };

  return (
    <section className="lg-glass fit-panel panel no-print rv" aria-labelledby="rv-title">
      <h2 id="rv-title"><IconSparkle /> {t('Get this session reviewed')}</h2>
      <div className="rv-grid">
        <div className="rv-option">
          <b>{t('AI coach')}</b>
          <p className="muted">Personalised AI review is coming soon. Your report stays in Fitzen.</p>
          <Action className="btn primary press" disabled>Ask AI</Action>
        </div>
        <div className="rv-option">
          <b>{t('A real coach')}</b>
          <p className="muted">{t('Pick a coach and send a request. Once they accept, you chat directly and they can open your session reports and history.')}</p>
          <Action className="btn glass press" aria-expanded={open} onClick={() => void openCoaches()}>{t('Ask a coach')}</Action>
        </div>
      </div>
      {open && <div className="rv-answer">
        {!supabase || !user ? <p>{t('Sign in to ask a coach.')} <Link to={`/auth?next=${encodeURIComponent(`/results/${session.id}`)}`}>{t('Sign in')}</Link></p>
          : session.source === 'demo' ? <p>{t('This is a demo session. Record your own attempt to ask a coach about it.')}</p>
          : coaches === null ? (msg ? null : <div className="spinner" aria-label={t('Loading coaches')} />)
          : coaches.length === 0 ? <p>{t('No coaches have joined yet. Invite yours to open the Coach portal from their Profile.')}</p>
          : <form className="rv-form" onSubmit={(e) => { e.preventDefault(); void send(); }}>
            <fieldset style={{border:0,padding:0}}><legend>Choose a coach</legend>
            {coaches.map(c=>{
              const listing=offers.find(o=>o.coach_id===c.id);
              return <label key={c.id} className="lg-glass fit-panel panel" style={{display:'block',marginBlock:8}}>
                <input type="radio" name="coach" checked={coach===c.id} onChange={()=>setCoach(c.id)}/> <b>{c.display_name}</b>
                {c.temporary && ' · Trial coach'} {c.organisation}
                <p>{listing ? listing.expertise+' · ₹'+listing.rate_inr+' per '+listing.billing_unit : 'Rates and expertise not listed'}</p>
                {c.id===coach && listing?.athletes_coached!=null && <small>{listing.athletes_coached} athletes coached · self-reported</small>}
              </label>;
            })}</fieldset>
            <label><input type="checkbox" required key={coach}/> I agree to share this summary now and my synced training reports, including past and future sets, once accepted. I can disconnect in Messages. No payment is taken.</label>
            <label className="field"><span>{t('Your question (optional)')}</span><textarea rows={2} maxLength={600} value={note} placeholder={t('e.g. My knees cave in on the last reps. What should I change?')} onChange={(e) => setNote(e.target.value)} /></label>
            <div className="row" style={{ flexWrap: 'wrap' }}><Action className="btn primary" disabled={busy || !coach}>{t(busy ? 'Sending…' : 'Send request')}</Action><RouteAction className="btn glass" to="/messages">{t('Open messages')}</RouteAction></div>
          </form>}
        {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'z-good' : 'z-bad'}>{msg.text}</p>}
      </div>}
    </section>
  );
}
