import { t } from './language';
/** Local deterministic coaching; athlete data never leaves the device. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { GlassAgentTabBar, GlassButton, GlassSheet } from '@zakisheriff/liquid-glass';
import { Icon } from '../x/ui';
import { localAdvice } from './assistantContext';
import { IconClose } from './icons';
import { ASSISTANT_EVENT, type AssistantContext, type AssistantOpen } from './openAssistant';

const STARTERS: Record<AssistantContext['kind'], string[]> = {
  help: ['How do I record a jump?', 'How do I analyse a video?', 'What do the colours mean?'],
  result: ['Review my session', 'What needs attention?', 'How do I improve?'],
  progress: ['How am I progressing?', 'What should I train next?', 'Am I training often enough?'],
  leaderboard: ['Where do I stand?', 'How do I climb this board?'],
};
// Minimal safe markdown: paragraphs, headings, bullet/numbered lists, **bold**. No HTML injection possible.
const inline = (s: string) => s.split(/\*\*(.+?)\*\*/g).map((p, i) => (i % 2 ? <strong key={i}>{p}</strong> : p));
function Md({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let items: string[] = [], ordered = false;
  const flush = () => {
    if (!items.length) return;
    const li = items.map((t, i) => <li key={i}>{inline(t)}</li>);
    out.push(ordered ? <ol key={out.length}>{li}</ol> : <ul key={out.length}>{li}</ul>);
    items = [];
  };
  for (const raw of text.split('\n')) {
    const l = raw.trim();
    const b = /^[-*•]\s+(.*)/.exec(l), n = /^\d+[.)]\s+(.*)/.exec(l), h = /^#{1,4}\s+(.*)/.exec(l);
    if (b || n) { if (items.length && ordered !== !!n) flush(); ordered = !!n; items.push((b ?? n)![1]!); continue; }
    flush();
    if (h) out.push(<h3 key={out.length}>{inline(h[1]!.replace(/\*\*/g, ''))}</h3>);
    else if (l) out.push(<p key={out.length}>{inline(l)}</p>);
  }
  flush();
  return <>{out}</>;
}

export default function Assistant() {
  const [open, setOpen] = useState(false);
  const [ctx, setCtx] = useState<AssistantContext>({ kind: 'help' });
  const [answer, setAnswer] = useState('');
  const [question, setQuestion] = useState('');
  const ask = (c: AssistantContext, q: string) => { setQuestion(q); setAnswer(localAdvice(c, q)); };
  const sheet = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const close = () => { setOpen(false); };
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<AssistantOpen>).detail;
      opener.current = document.activeElement as HTMLElement | null;
      setCtx(d.context); ask(d.context, d.prompt?.trim() ?? ''); setOpen(true);
    };
    window.addEventListener(ASSISTANT_EVENT, on);
    return () => window.removeEventListener(ASSISTANT_EVENT, on);
  }, []);
  useEffect(() => {
    if (!open) return;
    const root = document.getElementById('root');
    const wasInert = root?.inert;
    if (root) root.inert = true;
    const frame = requestAnimationFrame(() => sheet.current?.querySelector<HTMLElement>('button')?.focus());
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      if (e.key !== 'Tab') return;
      const f = [...(sheet.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled])') ?? [])];
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', k);
    return () => { document.removeEventListener('keydown', k); cancelAnimationFrame(frame); if (root) root.inert = wasInert ?? false; opener.current?.focus(); };
  }, [open]);
  const starters = STARTERS[ctx.kind];
  return <GlassSheet open={open} onClose={close} aria-label={t('Fitzen local coach')}>
      <div ref={sheet} className="fit-coach">
        <div className="row between">
          <div><h2 id="coach-title" style={{ margin: 0 }}>{t('Fitzen local coach')}</h2><p className="faint">{t("Guidance from your measurements. No account or internet needed.")}</p></div>
          <GlassButton icon={<IconClose />} onClick={close} aria-label={t("Close")} />
        </div>
        <div className="chips">{STARTERS[ctx.kind].map((s) => <GlassButton size="sm" key={s} onClick={() => ask(ctx, s)}>{t(s)}</GlassButton>)}</div>
        <div className="ai-log" role="status" aria-live="polite">{question && <p className="faint"><b>{t("You asked")}:</b> {t(question)}</p>}<Md text={answer} /></div>
        <p className="faint">{t("Rule-based guidance stays on this device. Screening estimates, not medical advice or a selection decision.")}</p>
        <GlassAgentTabBar aria-label={t('Fitzen local coach')} fade={false}
          items={starters.map((prompt, i) => {
            const name = (['reports', 'train', 'heart'] as const)[i]!;
            return { label: t(prompt), placeholder: t(prompt), icon: <Icon name={name} />, activeIcon: <Icon name={name} size={24} /> };
          })}
          activeIndex={Math.max(0, starters.indexOf(question))}
          onChange={i => ask(ctx, starters[i]!)} onSubmit={value => ask(ctx, value)} />
      </div>
    </GlassSheet>;
}
