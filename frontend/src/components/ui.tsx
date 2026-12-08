import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ScoredComplaint, ToolStep } from '../types';

type Tone = 'sage' | 'amber' | 'rose' | 'indigo' | 'neutral';

export function Badge({ tone = 'neutral', children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <span className={`badge ${tone === 'neutral' ? '' : tone}`} title={title}>
      {children}
    </span>
  );
}

export function Callout({ tone = 'indigo', title, children }: { tone?: 'indigo' | 'amber' | 'rose' | 'sage'; title?: string; children: ReactNode }) {
  return (
    <div className={`callout ${tone === 'indigo' ? '' : tone}`} role="note">
      <Icon name={tone === 'sage' ? 'check' : 'info'} />
      <div>
        {title && <strong>{title}</strong>}
        {children}
      </div>
    </div>
  );
}

/**
 * The "i" control. House rule: explanatory wording lives behind one of these, so
 * screens show data, labels and actions, and the explanation is one tap away.
 */
export function Info({ label = 'More information', align = 'left', children }: { label?: string; align?: 'left' | 'right'; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <span className="info-wrap no-print" ref={ref}>
      <button type="button" className="info-btn" aria-label={label} aria-expanded={open} title={label} onClick={() => setOpen((o) => !o)}>
        i
      </button>
      {open && (
        <span className={`info-pop ${align}`} role="note">
          <b className="info-title">{label}</b>
          {children}
        </span>
      )}
    </span>
  );
}

const BOUNDARY_TEXT = (
  <>
    A 100-block 311 complaint corroborates conditions on the block or in the neighborhood. It is not a record about an individual unit, a lease, or a unit-level inspection. Eviction filing counts are modeled neighborhood baselines calibrated to county and ACS data: they are not a live court docket and say nothing about one tenant’s case.
  </>
);

/** Short always-visible label plus the full boundary behind the "i". */
export function BoundaryInfo({ text }: { text?: string }) {
  return (
    <span className="row" style={{ gap: 6 }}>
      <Badge tone="indigo">Block-level evidence, not unit-level</Badge>
      <Info label="Evidentiary boundary">{text ?? BOUNDARY_TEXT}</Info>
    </span>
  );
}

/** The evidentiary boundary, stated the same way everywhere it appears. */
export function BoundaryCallout({ compact = false }: { compact?: boolean }) {
  return (
    <Callout title="Evidentiary boundary">
      {compact ? (
        <>A 100-block 311 record supports conditions on the block. It is not a record of this tenant’s unit or lease. Eviction counts are modeled neighborhood baselines, not a court docket.</>
      ) : (
        <ul>
          <li>
            A 100-block 311 complaint (<span className="mono">block_address</span>) corroborates conditions on the block or in the neighborhood. It is not a record about an individual unit, a lease, or a unit-level inspection.
          </li>
          <li>Eviction filing counts are modeled neighborhood baselines calibrated to county and ACS data. They are not a live court docket and say nothing about one tenant’s case.</li>
        </ul>
      )}
    </Callout>
  );
}

const STEP_TONE: Record<ToolStep['kind'], Tone> = {
  embed: 'indigo',
  vector: 'indigo',
  filter: 'rose',
  statute: 'neutral',
  relief: 'sage',
  tract: 'indigo',
  memo: 'neutral',
};

export function StepBadges({ steps }: { steps: ToolStep[] }) {
  return (
    <div className="steps" aria-label="Agent tool steps">
      {steps.map((s, i) => (
        <Badge key={i} tone={STEP_TONE[s.kind]} title={s.detail}>
          {s.label}
        </Badge>
      ))}
      <Info label="How this answer was produced">
        {steps.map((s, i) => (
          <span key={i} style={{ display: 'block', marginTop: i ? 6 : 0 }}>
            <b>{s.label}:</b> {s.detail}
          </span>
        ))}
      </Info>
    </div>
  );
}

export function VerdictBadges({ c }: { c: ScoredComplaint }) {
  return (
    <span className="row" style={{ gap: 4 }}>
      {c.verdict === 'corroborated' ? <Badge tone="sage">Open · Residential</Badge> : <Badge tone="rose">Excluded</Badge>}
      {c.is_planted_decoy && <Badge tone="rose">Planted decoy</Badge>}
      {c.same_block && <Badge>Same block</Badge>}
    </span>
  );
}

const ICONS: Record<string, string> = {
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm-6 9a6 6 0 0 0 12 0M12 18v3',
  stop: 'M7 7h10v10H7z',
  pause: 'M9 6v12M15 6v12',
  play: 'M8 5l11 7-11 7z',
  doc: 'M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 12 4 4',
  scale: 'M12 4v16M5 20h14M6 8h12M6 8l-3 6h6zM18 8l-3 6h6z',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm0-6v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1m0-12.8-2.1 2.1M7.7 16.3l-2.1 2.1',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 8v5m0-8v.5',
  check: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-4 9 3 3 5-6',
  x: 'M6 6l12 12M18 6 6 18',
  star: 'M12 4l2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0-5v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4m0-12.8L17 7M7 17l-1.4 1.4',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z',
  upload: 'M12 16V5m0 0-4 4m4-4 4 4M5 19h14',
  send: 'M4 12l16-7-6 16-3-7z',
  map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Zm0 0v14m6-12v14',
};

export function Icon({ name, size = 18 }: { name: keyof typeof ICONS | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name] ?? ICONS.info} />
    </svg>
  );
}
