import { Field, Action } from '../Controls';
import { t } from './language';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase, useUser } from '../lib/supabase';

/** /consent?child=<uuid>: a parent confirms, from their own email, that their under-18 child may appear on public boards. */
export default function Consent() {
  const child = new URLSearchParams(location.search).get('child') ?? '';
  const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(child);
  const user = useUser();
  const [checked, setChecked] = useState(false); // session restored from storage or from the magic-link URL
  const [req, setReq] = useState<{ display_name: string; birth_year: number; consented: boolean } | null | undefined>(undefined);
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { void supabase?.auth.getSession().then(() => setChecked(true)); }, []);
  useEffect(() => {
    if (!user || !valid) return;
    let live = true;
    setReq(undefined);
    void supabase!.rpc('consent_request', { child }).then(({ data, error }) => {
      if (!live) return;
      if (error) { setMsg(error.message); setReq(null); } else setReq((data as NonNullable<typeof req>[] | null)?.[0] ?? null);
    });
    return () => { live = false; };
  }, [user?.id, child, valid]);

  const run = async (f: () => Promise<string>) => {
    setBusy(true); setMsg('');
    try { setMsg(await f()); } catch (e) { setMsg((e as { message?: string })?.message || 'Something went wrong. Check your connection and try again.'); }
    setBusy(false);
  };

  let body: React.ReactNode;
  if (!supabase) body = <p>{t("Accounts aren't switched on yet, so there is nothing to confirm.")}</p>;
  else if (!valid) body = <p>{t("This link is incomplete. Ask your child to send the consent link again from their Fitzen profile.")}</p>;
  else if (!checked) body = <div className="spinner" aria-label={t("Checking sign-in")} />;
  else if (!user) body = (
    <form style={{ display: 'grid', gap: 12 }} onSubmit={(e) => { e.preventDefault(); void run(async () => {
      const { error } = await supabase!.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true, emailRedirectTo: location.href } });
      if (error) throw error;
      return `Check ${email.trim()} and open the link there to continue.`;
    }); }}>
      <p style={{ margin: 0 }}>{t("Your child asked for your permission to appear on Fitzen's public leaderboards. To confirm it is really you, sign in with the email address your child entered. We email you a link; no password.")}</p>
      <div className="field"><Field label={t("Your email")} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <Action className="btn primary" disabled={busy}>{busy ? 'Sending…' : 'Email me a link'}</Action>
    </form>
  );
  else if (req === undefined) body = <div className="spinner" aria-label={t("Loading request")} />;
  else if (!req) body = (<>
    <p>{t("We couldn't find a request for")} <b>{user.email}</b>{t(". The link only works for the parent email your child entered in Fitzen, and a child can't confirm for themselves.")}</p>
    <p className="muted">{t("If you signed in with a different email, sign out and open the link again from the right inbox.")}</p>
    <Action className="btn glass press" onClick={() => void supabase!.auth.signOut({ scope: 'local' })}>{t("Sign out")}</Action>
  </>);
  else if (req.consented) body = <>
    <p>{t("You confirmed public leaderboard sharing for")} <b>{req.display_name}</b>. <Link to="/">{t("Open Fitzen")}</Link></p>
    <Action className="btn danger" disabled={busy} onClick={() => run(async () => {
      const { data, error } = await supabase!.rpc('revoke_parent_consent', { child });
      if (error) throw error;
      if (!data) return 'The request changed; reload this page.';
      setReq({ ...req, consented: false });
      return 'Public sharing consent revoked.';
    })}>{t("Withdraw public sharing consent")}</Action>
  </>;
  else body = (<>
    <p style={{ marginTop: 0 }}>{t("{name} (born {year}) wants to appear on Fitzen's public leaderboards.", { name: req.display_name, year: req.birth_year })}</p>
    <ul style={{ paddingLeft: 18, lineHeight: 1.55 }}>
      <li>{t("Others see only their")} <b>{t("initials")}</b>{t(", their best score and form score per exercise, and where they rank in their city, state, country and the world. Never their full name, email, age, photos or video.")}</li>
      <li>{t("Video never leaves their phone. Fitzen stores only the exercise, the headline number, a form score and the date.")}</li>
      <li>{t("It also lets a coach whose squad they join see their full session reports (initials only). Without it, coaches see nothing.")}</li>
      <li>{t("Return to this link to withdraw consent yourself. It covers public leaderboards and squad coaches only, never AI processing.")}</li>
      <li>{t("Email sign-in verifies control of this mailbox. It does not independently verify adulthood or guardian status; further verification is required before a public youth release.")}</li>
    </ul>
    <Action className="btn primary block" disabled={busy} onClick={() => run(async () => {
      const { data, error } = await supabase!.rpc('give_parent_consent', { child });
      if (error) throw error;
      if (!data) return 'This could not be confirmed. The request may have changed; ask your child to send a new link.';
      setReq({ ...req, consented: true });
      return 'Confirmed.';
    })}>{t("I am the parent or guardian and I agree")}</Action>
  </>);

  return (
    <div className="app x pf-consent">
      <main className="page" style={{ maxWidth: 560 }}>
        <p className="subtitle">Fitzen</p>
        <h1 className="large-title">{t("Parent consent")}</h1>
        <section className="lg-glass fit-panel panel" style={{ marginTop: 18 }}>
          {body}
          {msg && <p role="status" aria-live="polite" className="muted" style={{ marginBottom: 0 }}>{msg}</p>}
        </section>
      </main>
    </div>
  );
}
