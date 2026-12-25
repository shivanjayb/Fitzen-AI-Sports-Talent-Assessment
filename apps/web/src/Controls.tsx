import { useState, forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes } from 'react';
import { GlassAlert, GlassButton, GlassInput, type GlassButtonProps } from '@zakisheriff/liquid-glass';
import { useHref, useLinkClickHandler, type LinkProps } from 'react-router-dom';

// Translate the two generations of Fitzen action styles without stacking
// their original press transforms and shadows over the library's lens.
function surface(className = '', pressed = false): GlassButtonProps {
  const tokens = new Set(className.split(/\s+/));
  const has = (...names: string[]) => names.some(name => tokens.has(name));
  const selected = pressed || has('on', 'active');
  const danger = has('danger', 'x-account-danger', 'x-labs-del');
  const filled = has('primary', 'accent', 'finish') || (has('x-btn', 'pf-button') && !has('ghost','demo'));
  const compact = has('pf-button', 'small', 'x-chip', 'chip', 'x-text-button', 'x-icon-btn');
  const keep = [...tokens].filter(t => /^(x-close|x-home-push|x-journal-save|x-auth-resend|block|no-print)$/.test(t));
  return {
    className: ['fit-action', ...(filled && has('finish') ? ['is-accent'] : []), ...keep].join(' '),
    destructive: danger,
    size: has('pf-button') && has('primary', 'demo') ? 'lg' : compact ? 'sm' : 'md',
    variant: filled ? 'filled' : selected ? 'tinted-filled' : 'glass',
    tint: danger ? undefined : filled ? (has('finish') ? '#c8400b' : 'var(--fit-solid, #161616)') : selected ? 'var(--fit-selected)' : undefined,
  };
}

export const Action = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(
  function Action({ className, type = 'submit', children, ...rest }, ref) {
    const pressed = rest['aria-pressed'];
    const appearance = surface(className, pressed === true || pressed === 'true');
    const icon = /\b(icon|x-icon-btn|round|head-btn|x-nutrition-attach|x-nutrition-send)\b/.test(className ?? '');
    return <GlassButton {...appearance} {...rest} ref={ref} type={type}
      icon={icon ? children : undefined}>{icon ? undefined : children}</GlassButton>;
  }
);

// Retain router state, relative paths, modified clicks and real anchor URLs.
export function RouteAction({ to, replace, state, relative, preventScrollReset, target, onClick, className, children, ...rest }: LinkProps) {
  const href = useHref(to, { relative });
  const navigate = useLinkClickHandler<HTMLAnchorElement>(to, { replace, state, relative, preventScrollReset, target });
  return <GlassButton {...surface(className)} {...rest as GlassButtonProps} href={href} target={target}
    onClick={event => {
      const linkEvent = event as unknown as React.MouseEvent<HTMLAnchorElement>;
      onClick?.(linkEvent);
      if (!linkEvent.defaultPrevented) navigate(linkEvent);
    }}>{children}</GlassButton>;
}

export const Field = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label?: string }>(
  function Field({ value, className, ...rest }, ref) {
    return <GlassInput {...rest} ref={ref} className={className === 'x-input' ? undefined : className}
      value={value == null ? undefined : String(value)} />;
  }
);

// Keep the confirmation local to its trigger. A route change or a different
// record unmounts the pending action instead of leaving a global handler.
export function ConfirmAction({ message, onConfirm, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  message: string; onConfirm: () => void;
}) {
  const [pending, setPending] = useState<string>();
  const close = () => setPending(undefined);
  return <>
    <Action {...props} type="button" onClick={() => setPending(message)}>{children}</Action>
    <GlassAlert open={pending === message && !props.disabled} onClose={close}
      title={String(children)} message={message} actions={[
        { label: 'Cancel', role: 'cancel', onSelect: close },
        { label: String(children), role: 'destructive', onSelect: () => {
          close();
          if (pending === message && !props.disabled) onConfirm();
        } },
      ]} />
  </>;
}

// Preserve the grid or row of a composite action, including its metadata,
// instead of reducing it to a single-line pill.
export function GlassRow({className = '', type = 'submit', ...props}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <GlassButton variant="clear" type={type} className={`fit-composite ${className}`} {...props} />;
}
