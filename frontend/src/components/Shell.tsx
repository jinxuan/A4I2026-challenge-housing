import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { SOURCE_LABEL, dataStatus } from '../api/complaintSource';
import { NavLink } from 'react-router-dom';
import { METROS, METRO_ORDER, TRACKS } from '../data/metros';
import { hearingLabel } from '../lib/format';
import { useCase } from '../state/CaseContext';
import type { MetroId, TrackId } from '../types';
import { Badge, Icon } from './ui';

const NAV = [
  { to: '/', label: 'Intake & Voice', icon: 'mic', end: true },
  { to: '/brief', label: 'Stabilization Brief', icon: 'doc' },
  { to: '/evidence-and-relief', label: 'Evidence & Relief', icon: 'search' },
  { to: '/equity-and-tracts', label: 'Equity & Tracts', icon: 'scale' },
  { to: '/history-map', label: 'History Map', icon: 'map' },
  { to: '/provenance', label: 'Provenance', icon: 'info' },
];

export function Shell({ children }: { children: ReactNode }) {
  const c = useCase();
  const [open, setOpen] = useState(false);
  const metro = METROS[c.metro];
  const urgent = c.signals.hearingDays !== null && c.signals.hearingDays <= 3;

  return (
    <div className="app">
      <nav className="rail" aria-label="Primary">
        <div className="brand">
          <strong>NY Bridgeway</strong>
          <span>Housing stability &amp; eviction prevention · Agents for Impact 2026</span>
        </div>
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `nav${isActive ? ' active' : ''}`}>
            <Icon name={n.icon} />
            {n.label}
          </NavLink>
        ))}
        <div className="rail-foot">Drafts for attorney review. Not legal advice.</div>
      </nav>

      <div className="main">
        <header className="topbar">
          <span className="row" style={{ gap: 8 }}>
            <span className="eyebrow">Active case</span>
            <span className="mono">{c.segments.length ? c.caseId : 'no intake yet'}</span>
            {c.signals.hearingDays !== null && <Badge tone={urgent ? 'amber' : 'neutral'}>{hearingLabel(c.signals.hearingDays)}</Badge>}
          </span>
          <span className="spacer" />
          <label className="row" style={{ gap: 6 }}>
            <span className="sr-only">Metro</span>
            <select className="input" value={c.metro} onChange={(e) => c.setMetro(e.target.value as MetroId)} aria-label="Metro">
              {METRO_ORDER.map((id) => (
                <option key={id} value={id}>
                  {METROS[id].name} ({METROS[id].stateFips})
                </option>
              ))}
            </select>
          </label>
          <select className="input" value={c.track} onChange={(e) => c.setTrack(e.target.value as TrackId)} aria-label="Track">
            {(Object.keys(TRACKS) as TrackId[]).map((t) => (
              <option key={t} value={t}>
                {TRACKS[t].label}
              </option>
            ))}
          </select>
          <button className="pill" onClick={() => setOpen(true)} aria-haspopup="dialog">
            <span className="dot" />
            Real
            <span className="dot indigo" />
            Modeled
            <span className="muted">· {metro.name}</span>
          </button>
          <DataPill />
          <AgentPill />
          <NavLink to="/settings" className={({ isActive }) => `btn icon ghost${isActive ? ' active' : ''}`} aria-label="Settings" title="Settings">
            <Icon name="gear" />
          </NavLink>
          <button className="btn icon ghost" onClick={c.toggleTheme} aria-label={`Switch to ${c.theme === 'light' ? 'dark' : 'light'} theme`}>
            <Icon name={c.theme === 'light' ? 'moon' : 'sun'} />
          </button>
        </header>
        <main className="page">{children}</main>
      </div>

      {open && <ProvenanceDrawer onClose={() => setOpen(false)} />}
    </div>
  );
}

function DataPill() {
  const raw = useSyncExternalStore(dataStatus.subscribe, dataStatus.get);
  const { metro } = useCase();
  // The store reflects the last query; the pill must reflect the metro on screen now.
  const willBeLive = metro === 'nyc' && raw.nycLive;
  const d = !willBeLive ? { ...raw, source: 'fixture' as const, fetchedAt: null } : raw.source === 'fixture' ? { ...raw, source: 'nyc-open-data' as const } : raw;
  const label = d.source === 'nyc-open-data' ? '311: NYC Open Data' : d.source === 'fixture' ? '311: fixture' : '311: fixture fallback';
  const title = d.source === 'fixture-fallback' ? `NYC Open Data could not be reached (${d.error}). Showing fixture rows.` : `${SOURCE_LABEL[d.source]}${d.fetchedAt ? `, ${d.rows} rows retrieved ${new Date(d.fetchedAt).toLocaleTimeString()}` : ''}`;
  return (
    <span className="pill" style={{ cursor: 'default' }} title={title} role="status">
      <span className={`dot ${d.source === 'nyc-open-data' ? '' : d.source === 'fixture' ? 'indigo' : 'amber'}`} />
      {label}
    </span>
  );
}

function AgentPill() {
  const { agent } = useCase();
  const label = agent.source === 'live' ? 'Live agent' : agent.source === 'mock' ? 'Mock agent' : 'Mock fallback';
  const title =
    agent.source === 'live'
      ? `Connected to ${agent.endpoint}`
      : agent.source === 'mock'
        ? 'Deterministic mock adapter with fixture data. Connect an ADK agent under Settings → Agent connection.'
        : `Live endpoint failed (${agent.lastError}). Showing mock fixture output.`;
  return (
    <span className="pill" style={{ cursor: 'default' }} title={title} role="status">
      <span className={`dot ${agent.source === 'live' ? '' : agent.source === 'mock' ? 'indigo' : 'amber'}`} />
      {label}
    </span>
  );
}

export function ProvenanceDrawer({ onClose }: { onClose: () => void }) {
  const { metro: id, agent } = useCase();
  const metro = METROS[id];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="side-drawer stack" role="dialog" aria-modal="true" aria-label="Data provenance and metro status">
        <div className="row between">
          <h2>Provenance · {metro.name}</h2>
          <button className="btn icon ghost" onClick={onClose} aria-label="Close" autoFocus>
            <Icon name="x" />
          </button>
        </div>

        {agent.source !== 'live' && (
          <div className="callout amber" role="note">
            <Icon name="info" />
            <div>
              <strong>You are viewing fixture data</strong>
              The mock adapter is answering. Tract metrics, statutes summaries and relief programs are deterministic stand-ins, not query results. For New York, 311 rows are live from NYC Open Data when the top bar says so; everything else is fixture.
            </div>
          </div>
        )}

        <div className="glass tight sunken">
          <div className="row" style={{ marginBottom: 6 }}>
            <span className="dot" />
            <h3>Real public data</h3>
          </div>
          <p className="small">
            <span className="mono">acs_tract_housing_tenure</span>: ACS tract-level tenure, rent burden and vehicle access.
          </p>
          <p className="small" style={{ marginTop: 6 }}>
            <span className="mono">municipal_311_housing_complaints</span>: 311 housing complaints at 100-block precision (<span className="mono">block_address</span>), never unit level.
          </p>
        </div>

        <div className="glass tight sunken">
          <div className="row" style={{ marginBottom: 6 }}>
            <span className="dot indigo" />
            <h3>Modeled data</h3>
          </div>
          <p className="small">
            <span className="mono">court_eviction_filings</span>: modeled counts calibrated to county and ACS baselines, four quarters per tract. Never a live court docket. Shown as one pre-aggregated annual total per tract.
          </p>
        </div>

        <div className="glass tight sunken">
          <div className="row" style={{ marginBottom: 6 }}>
            <span className="dot rose" />
            <h3>Planted decoys</h3>
          </div>
          <p className="small">
            <span className="mono">DECOY-*</span> rows are near-miss complaints (commercial, closed, zero-violation) planted to test filtering. They are always shown with the reason they were excluded.
          </p>
        </div>

        <div>
          <span className="eyebrow">Metro structure</span>
          <p className="small" style={{ marginTop: 4 }}>
            {metro.countyLabel} · state FIPS <span className="mono">{metro.stateFips}</span> · example GEOID <span className="mono">{metro.tractGeoids[metro.tractGeoids.length - 2]}</span>
          </p>
          <p className="small" style={{ marginTop: 6 }}>{metro.structureNote}</p>
          {metro.published311 && (
            <p className="small num" style={{ marginTop: 6 }}>
              Residential 311: <b>{metro.published311.open}</b> open vs <b>{metro.published311.closed}</b> closed · severe rent burden <b>{metro.baselineSevereBurdenPct}%</b>
            </p>
          )}
        </div>

        <NavLink to="/provenance" className="btn" onClick={onClose}>
          Full provenance and guardrails
        </NavLink>
      </aside>
    </>
  );
}
