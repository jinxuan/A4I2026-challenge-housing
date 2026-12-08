import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, BoundaryInfo, Icon, Info, StepBadges } from '../components/ui';
import { METROS, TRACKS } from '../data/metros';
import { hearingLabel } from '../lib/format';
import { useCase } from '../state/CaseContext';
import { VoicePanel } from '../voice/VoicePanel';
import { Waveform } from '../voice/Waveform';

const FOLLOW_UPS = [
  'Why did you exclude that boiler complaint?',
  'Which statute covers withholding rent here?',
  'Does the relief fund require an open 311 case?',
  'How should I approach this conversation?',
  'Draft the intake memo for tonight.',
];

export default function Intake() {
  const c = useCase();
  const [q, setQ] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [c.turns.length, c.busy]);

  const b = c.brief;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>
            Intake &amp; voice triage
            <Info label="About this workspace">
              {TRACKS[c.track].blurb} Scoped to {METROS[c.metro].name}. Capture the tenant’s statement by voice, upload or typing, correct it, attach their documents, then send it to the agent.
            </Info>
          </h1>
        </div>
      </div>

      <div className="grid-2">
        <VoicePanel />

        <section className="glass" aria-labelledby="thread-h" style={{ position: 'sticky', top: 76 }}>
          <header>
            <h2 id="thread-h">Bridgeway thread</h2>
            <Info label="How the agent works" align="right">
              A multi-turn conversation with the ADK agent. On each intake it searches 311 complaints for records that match the tenant’s words, applies hard filters (residential, still open, not a zero-violation inspection), then looks up statutes, relief programs and tract context and drafts the memo. 311 records are block-level, not unit-level, and eviction counts are modeled baselines, not a court docket.
            </Info>
          </header>

          <div className="thread" aria-live="polite">
            {c.turns.length === 0 && (
              <p className="muted small">Send a transcript to start.</p>
            )}
            {c.turns.map((t) => (
              <article key={t.id} className={`turn ${t.role}`}>
                <div className="meta">
                  {t.role === 'agent' ? 'Bridgeway' : 'You'} · <span className="num">{new Date(t.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                <div className="pre">{t.text}</div>
                {t.steps && <StepBadges steps={t.steps} />}
                {t.boundary && (
                  <div style={{ marginTop: 10 }}>
                    <BoundaryInfo text={t.boundary} />
                  </div>
                )}
                {t.briefCaseId && (
                  <div style={{ marginTop: 10 }}>
                    <Link className="btn sm" to={`/brief/${t.briefCaseId}`}>
                      <Icon name="doc" size={14} /> Open stabilization brief
                    </Link>
                  </div>
                )}
              </article>
            ))}
            {c.busy && (
              <div className="turn" role="status">
                <div className="meta">Bridgeway is working{c.agent.activity ? ` · ${c.agent.activity}` : ''}</div>
                <div style={{ width: 220 }}>
                  <Waveform analyser={null} active={false} breathing />
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <hr className="divider" />
          <div className="row" aria-label="Suggested follow-ups">
            {FOLLOW_UPS.map((f) => (
              <button key={f} className="chip" onClick={() => void c.ask(f)} disabled={c.busy}>
                {f}
              </button>
            ))}
          </div>
          <form
            className="row"
            style={{ marginTop: 10 }}
            onSubmit={(e) => {
              e.preventDefault();
              void c.ask(q);
              setQ('');
            }}
          >
            <input className="input" style={{ flex: 1, minWidth: 160 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask a follow-up" aria-label="Ask Bridgeway a follow-up" />
            <button className="btn primary" type="submit" disabled={!q.trim() || c.busy}>
              Ask
            </button>
          </form>
        </section>
      </div>

      {b && (
        <aside className="drawer-bar" aria-label="Stabilization brief preview">
          <div>
            <div className="eyebrow">Brief ready</div>
            <span className="mono">{b.caseId}</span>
          </div>
          <Badge tone="sage">
            <span className="num">{b.corroborated.length}</span> corroborating
          </Badge>
          <Badge tone="rose">
            <span className="num">{b.excluded.length}</span> excluded
          </Badge>
          <Badge tone={b.signals.hearingDays !== null && b.signals.hearingDays <= 3 ? 'amber' : 'neutral'}>{hearingLabel(b.signals.hearingDays)}</Badge>
          <span className="small" style={{ flex: 1, minWidth: 160 }}>
            {b.programs[0]?.program_name}
            {b.fallback && <span className="muted"> · fallback path drafted</span>}
          </span>
          <Link className="btn primary" to={`/brief/${b.caseId}`}>
            Open full brief
          </Link>
        </aside>
      )}
    </>
  );
}
