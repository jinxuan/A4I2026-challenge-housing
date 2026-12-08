import { useState, useSyncExternalStore } from 'react';
import { agentConfig, testAdkConnection, type AgentMode } from '../api';
import { dataStatus } from '../api/complaintSource';
import { NYC_311_DATASET } from '../api/nycOpenData';
import { Badge, BoundaryCallout, Callout, Info } from '../components/ui';
import { METROS, METRO_ORDER } from '../data/metros';
import { mapsConfig } from '../lib/googleMaps';
import { useCase } from '../state/CaseContext';

const TABLES: { name: string; kind: 'Real' | 'Modeled' | 'Reference'; note: string }[] = [
  { name: 'acs_tract_housing_tenure', kind: 'Real', note: 'ACS tract-level tenure, renter_hh_rent_50_pct_plus_count, no_vehicle_rate, and audit_* shares (audit use only).' },
  { name: 'municipal_311_housing_complaints', kind: 'Real', note: '311 housing complaints at 100-block precision (block_address). Contains planted DECOY-* near-miss rows. For New York this app can read live HPD 311 rows from NYC Open Data instead.' },
  { name: 'court_eviction_filings', kind: 'Modeled', note: 'Four modeled quarters per tract, calibrated to county and ACS baselines. Never a live court docket.' },
  { name: 'municipal_housing_ordinance_statutes', kind: 'Reference', note: 'code_citation, ordinance_title and protections per metro.' },
  { name: 'rental_relief_program_bulletins', kind: 'Reference', note: 'Four programs with requires_open_habitability_case, residential_tenants_only and intake_url.' },
];

const GUARDRAILS: { title: string; body: string; where: string }[] = [
  { title: 'GEOIDs are strings', body: 'census_tract_geoid is an 11-character string in every type, request body and table. It is never parsed to a number, so leading zeros survive.', where: 'types.ts → Geoid' },
  { title: 'No 4× join inflation', body: 'The four quarterly filing rows are summed to one annual row per tract before any join with 311 counts.', where: 'data/fixtures.ts → buildTracts' },
  { title: 'Vector search plus hard filters', body: "Similarity only nominates candidates. A record corroborates only if property_type = 'Residential' AND closed_date IS NULL and it is not a zero-violation inspection.", where: 'api/mockAdapter.ts → hardFilter' },
  { title: 'Decoys shown, with reasons', body: 'Excluded rows are never hidden. Each lists the filter it failed. The filter does not key on the DECOY- prefix.', where: 'Brief §1, Evidence explorer' },
  { title: 'audit_* separation', body: 'audit_* fields exist only on the EquityAudit types and are returned only by getEquityAudit, which is called after output. No search or triage request type can carry them.', where: 'types.ts, data/auditFixtures.ts' },
  { title: 'Emotion cues stay advisory', body: 'Tenant state is estimated from wording and voice pace with the triggering phrases shown. Only a counselor-confirmed state reaches the brief, as a communication note. It is never read by search, eligibility or ranking.', where: 'lib/emotion.ts, api/mockAdapter.ts → triage' },
  { title: 'Explanations behind "i"', body: 'Screens show data, labels and actions. Explanatory wording sits behind an information button next to the thing it explains. Alerts that need action stay visible.', where: 'components/ui.tsx → Info' },
  { title: 'Evidentiary boundary', body: 'Every surface that shows 311 or filing data repeats that it is block-level or modeled, not unit-level or a docket.', where: 'components/ui.tsx → BoundaryCallout' },
];

function MapsSettings() {
  const maps = useSyncExternalStore(mapsConfig.subscribe, mapsConfig.get);
  const [draft, setDraft] = useState(maps.key);
  return (
    <section className="glass">
      <header>
        <h2>
          Google Maps
          <Info label="Google Maps on the history map">
            The complaint history map draws on Google Maps when a Maps JavaScript API key is set here or in <span className="mono">VITE_GOOGLE_MAPS_API_KEY</span>. The key is kept in this browser only. A Maps JavaScript key is visible to the browser by design, so restrict it by HTTP referrer in the Google Cloud console and enable only the Maps JavaScript API. Without a key, or if Google rejects it, the map uses OpenStreetMap tiles. Only ZIP-level counts are drawn: no address is sent to Google. After changing a key that was already loaded, reload the page.
          </Info>
        </h2>
        <Badge tone={maps.authFailed ? 'amber' : maps.key ? 'sage' : 'neutral'}>{maps.authFailed ? 'Key rejected · OpenStreetMap' : maps.key ? 'Key set' : 'No key · OpenStreetMap'}</Badge>
      </header>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          mapsConfig.setKey(draft);
        }}
      >
        <label className="field" style={{ flex: 1, minWidth: 240 }}>
          <span>Maps JavaScript API key</span>
          <input className="input mono" type="password" autoComplete="off" value={draft} placeholder="AIza…" onChange={(e) => setDraft(e.target.value)} />
        </label>
        <button className="btn primary" type="submit" disabled={draft.trim() === maps.key}>
          Save
        </button>
        {maps.key && (
          <button
            className="btn"
            type="button"
            onClick={() => {
              setDraft('');
              mapsConfig.setKey('');
            }}
          >
            Remove
          </button>
        )}
      </form>
    </section>
  );
}

function TranscriptionSettings() {
  const cfg = useSyncExternalStore(agentConfig.subscribe, agentConfig.get);
  const [app, setApp] = useState(cfg.liveAppName);
  const [test, setTest] = useState<{ ok: boolean; message: string } | null>(null);
  const live = cfg.transcription === 'gemini-live';
  return (
    <section className="glass">
      <header>
        <h2>
          Live transcription
          <Info label="Live transcription engines">
            <b>Gemini Live</b> (default) streams microphone audio as 16 kHz PCM over a WebSocket to the ADK server’s <span className="mono">/run_live</span> endpoint, using the base URL and user ID from Agent connection, and shows the input transcription it returns. It works in every browser and detects the spoken language. The API key stays on the ADK server. It needs an ADK app whose model is a Gemini Live model; a ready-made one is in <span className="mono">agent-samples/live_transcriber</span>. Whatever the model says back is ignored: nothing here is addressed to the tenant. <b>Browser speech recognition</b> uses the Web Speech API in Chrome, Edge and Safari. If Gemini Live cannot be reached when a recording starts, that recording uses browser captions and says so. Audio is streamed for transcription only and is not stored by this app.
          </Info>
        </h2>
        <Badge tone={live ? 'sage' : 'indigo'}>{live ? 'Gemini Live · browser fallback' : 'Browser only'}</Badge>
      </header>
      <div className="stack" style={{ gap: 12 }}>
        <div className="seg" role="group" aria-label="Live transcription engine">
          <button aria-pressed={live} onClick={() => agentConfig.set({ transcription: 'gemini-live' })}>
            Gemini Live
          </button>
          <button aria-pressed={!live} onClick={() => agentConfig.set({ transcription: 'browser' })}>
            Browser speech recognition
          </button>
        </div>
        {live && (
          <>
            <div className="grid-auto" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
              <label className="field">
                <span>Live app name (agent folder)</span>
                <input className="input mono" value={app} placeholder="live_transcriber" onChange={(e) => setApp(e.target.value)} onBlur={() => app.trim() && agentConfig.set({ liveAppName: app.trim() })} />
              </label>
              <label className="field">
                <span>Response modality</span>
                <select className="input" value={cfg.liveModality} onChange={(e) => agentConfig.set({ liveModality: e.target.value === 'TEXT' ? 'TEXT' : 'AUDIO' })}>
                  <option value="AUDIO">Audio (native-audio models)</option>
                  <option value="TEXT">Text</option>
                </select>
              </label>
              <label className="field">
                <span>ADK server</span>
                <input className="input mono" value={cfg.adkBaseUrl} readOnly aria-describedby="live-base-note" />
              </label>
            </div>
            <div className="row">
              <button className="btn" onClick={async () => setTest(await testAdkConnection({ ...cfg, appName: app.trim() || cfg.liveAppName }))}>
                Test connection
              </button>
              <span id="live-base-note" className="small muted">Server and user ID come from Agent connection.</span>
            </div>
            {test && (
              <Callout tone={test.ok ? 'sage' : 'amber'} title={test.ok ? 'Live app reachable' : 'Live app not reachable'}>
                {test.message}
              </Callout>
            )}
          </>
        )}
      </div>
    </section>
  );
}

const MODES: { id: AgentMode; label: string }[] = [
  { id: 'mock', label: 'Mock agent' },
  { id: 'adk', label: 'ADK agent (api_server)' },
  { id: 'rest', label: 'Custom REST' },
];

function AgentConnection() {
  const saved = useSyncExternalStore(agentConfig.subscribe, agentConfig.get);
  const [draft, setDraft] = useState(saved);
  const [test, setTest] = useState<{ ok: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const field = (key: 'adkBaseUrl' | 'appName' | 'userId' | 'restBaseUrl', label: string, placeholder: string) => (
    <label className="field">
      <span>{label}</span>
      <input className="input mono" value={draft[key]} placeholder={placeholder} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} />
    </label>
  );
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="seg" role="group" aria-label="Agent backend">
        {MODES.map((m) => (
          <button key={m.id} aria-pressed={draft.mode === m.id} onClick={() => setDraft({ ...draft, mode: m.id })}>
            {m.label}
          </button>
        ))}
      </div>
      {draft.mode !== 'rest' && (
        <div className="grid-auto" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
          {field('adkBaseUrl', 'Base URL', '/adk or https://…run.app')}
          {field('appName', 'App name (agent folder)', 'agent')}
          {field('userId', 'User ID', 'paralegal-01')}
        </div>
      )}
      {draft.mode === 'rest' && field('restBaseUrl', 'Base URL', 'https://…')}
      <div className="row">
        <button
          className="btn primary"
          disabled={!dirty}
          onClick={() => {
            agentConfig.set(draft);
            setTest(null);
          }}
        >
          Save
        </button>
        {draft.mode !== 'rest' && (
          <button
            className="btn"
            disabled={testing}
            onClick={async () => {
              setTesting(true);
              setTest(await testAdkConnection(draft));
              setTesting(false);
            }}
          >
            {testing ? 'Testing…' : 'Test connection'}
          </button>
        )}
        {saved.mode !== 'mock' && !dirty && <span className="small muted mono">{saved.mode === 'adk' ? `${saved.adkBaseUrl} · ${saved.appName}` : saved.restBaseUrl}</span>}
      </div>
      {test && (
        <Callout tone={test.ok ? 'sage' : 'amber'} title={test.ok ? 'Agent reachable' : 'Agent not reachable'}>
          {test.message}
        </Callout>
      )}
    </div>
  );
}

export default function Settings() {
  const { agent, metro } = useCase();
  const data = useSyncExternalStore(dataStatus.subscribe, dataStatus.get);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>
            Data provenance, stack &amp; guardrails
            <Info label="About this page">What is real, what is modeled, how the agent reaches its answers, and the rules the interface enforces. This is the reference page, so its explanations are shown in full.</Info>
          </h1>
        </div>
      </div>

      <div className="stack">
        <section className="glass">
          <header>
            <h2>
              Agent connection
              <Info label="Connecting the agent">
                <b>Mock</b> runs a deterministic in-browser agent on fixture data. <b>ADK agent</b> talks to the Python ADK agent from the challenge repository, served by <span className="mono">adk api_server</span> locally or on Cloud Run: the app opens one session per case, streams the run from <span className="mono">/run_sse</span>, and reads the single <span className="mono">brief</span> key the agent writes to session state. The base URL <span className="mono">/adk</span> is this dev server’s proxy to <span className="mono">http://localhost:8000</span> (change it with <span className="mono">ADK_PROXY_TARGET</span>), which avoids CORS and works for people on the shared link; a full URL needs <span className="mono">--allow_origins</span> on the server. The app name is the agent’s folder name. <b>Custom REST</b> is the JSON contract in <span className="mono">liveAdapter.ts</span>. If a live call fails, that call falls back to the mock and the status pill says so.
              </Info>
            </h2>
            <Badge tone={agent.source === 'live' ? 'sage' : agent.source === 'mock' ? 'indigo' : 'amber'}>
              {agent.source === 'live' ? 'Live agent' : agent.source === 'mock' ? 'Mock adapter' : 'Mock fallback'}
            </Badge>
          </header>
          <AgentConnection />
          {agent.source === 'mock-fallback' && (
            <Callout tone="amber" title="Live endpoint is not answering">
              <span className="mono">{agent.endpoint}</span> returned an error (<span className="mono">{agent.lastError}</span>). Results on screen are mock fixtures until it recovers.
            </Callout>
          )}
        </section>

        <TranscriptionSettings />

        <MapsSettings />

        <section className="glass">
          <header>
            <h2>NYC Open Data</h2>
            <Badge tone={data.source === 'nyc-open-data' ? 'sage' : data.source === 'fixture-fallback' ? 'amber' : 'indigo'}>
              {data.source === 'nyc-open-data' ? `Live · ${data.rows} rows` : data.source === 'fixture-fallback' ? 'Unreachable · fixture fallback' : metro === 'nyc' && data.nycLive ? 'Enabled' : 'Not in use'}
            </Badge>
          </header>
          <p>
            For New York, 311 evidence is read live from <a href="https://data.cityofnewyork.us/resource/erm2-nwe9" target="_blank" rel="noreferrer">{NYC_311_DATASET.name}</a> (<span className="mono">{NYC_311_DATASET.id}</span>): HPD complaints from the last 12 months on the reported 100-block.
          </p>
          <div className="seg" role="group" aria-label="New York 311 source" style={{ margin: '12px 0' }}>
            <button aria-pressed={data.nycLive} onClick={() => dataStatus.setNycLive(true)}>
              NYC Open Data (live)
            </button>
            <button aria-pressed={!data.nycLive} onClick={() => dataStatus.setNycLive(false)}>
              Fixture rows with planted decoys
            </button>
          </div>
          <ul className="small stack" style={{ margin: 0, paddingLeft: 18, gap: 4 }}>
            <li>Only a street name and a 100-block house-number pattern are sent. The tenant’s exact address, unit and transcript never leave the browser.</li>
            <li>Returned addresses are masked to the 100-block before display.</li>
            <li>The dataset has no census tract or violation count. Tracts resolve only for blocks the app already knows; violation counts show as n/a.</li>
            <li>Match scores on live rows are keyword overlap, not vector similarity. Embedding search needs the backend.</li>
            <li>Live data has no planted <span className="mono">DECOY-*</span> rows. Switch to fixture rows to demonstrate the decoy filter.</li>
            <li>Tract metrics, the equity audit, statutes summaries and relief programs are still fixtures.</li>
            <li>Optional: set <span className="mono">VITE_NYC_OPEN_DATA_APP_TOKEN</span> to raise the anonymous rate limit.</li>
          </ul>
          {data.source === 'fixture-fallback' && (
            <div style={{ marginTop: 10 }}>
              <Callout tone="amber" title="NYC Open Data could not be reached">
                <span className="mono">{data.error}</span>. Fixture rows are shown until it responds.
              </Callout>
            </div>
          )}
        </section>

        <section className="glass">
          <header>
            <h2>Data provenance</h2>
          </header>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Table</th>
                  <th>Status</th>
                  <th>What it is</th>
                </tr>
              </thead>
              <tbody>
                {TABLES.map((t) => (
                  <tr key={t.name}>
                    <td className="mono">{t.name}</td>
                    <td>
                      <Badge tone={t.kind === 'Real' ? 'sage' : t.kind === 'Modeled' ? 'indigo' : 'neutral'}>{t.kind}</Badge>
                    </td>
                    <td className="small">{t.note}</td>
                  </tr>
                ))}
                <tr>
                  <td className="mono">DECOY-*</td>
                  <td>
                    <Badge tone="rose">Planted</Badge>
                  </td>
                  <td className="small">Near-miss 311 rows (commercial, closed or abated, zero-violation) inserted to test that semantic search is paired with relational filters.</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div style={{ marginTop: 12 }}>
            <BoundaryCallout />
          </div>
        </section>

        <section className="glass">
          <header>
            <h2>Metro scope</h2>
          </header>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Metro</th>
                  <th>State FIPS</th>
                  <th>Counties</th>
                  <th>Structure note</th>
                </tr>
              </thead>
              <tbody>
                {METRO_ORDER.map((id) => (
                  <tr key={id}>
                    <td>
                      <b>{METROS[id].name}</b> {id === metro && <Badge tone="sage">Selected</Badge>}
                    </td>
                    <td className="mono">{METROS[id].stateFips}</td>
                    <td className="small">{METROS[id].countyLabel}</td>
                    <td className="small">{METROS[id].structureNote}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="glass">
          <header>
            <h2>Agent architecture</h2>
          </header>
          <ol className="stack" style={{ margin: 0, paddingLeft: 20, gap: 8 }}>
            <li>
              <b>ADK agent</b> (Cloud Run or Agent Runtime) holds the multi-turn conversation and decides which tools to call.
            </li>
            <li>
              <b>BigQuery <span className="mono">AI.EMBED</span></b> with <span className="mono">gemini-embedding-2</span> embeds the edited transcript.
            </li>
            <li>
              <b><span className="mono">VECTOR_SEARCH</span></b> retrieves the nearest 311 complaints for the selected metro.
            </li>
            <li>
              <b>Custom filter tool</b> applies the hard relational predicates and returns kept and excluded rows, each with reasons.
            </li>
            <li>
              <b>MCP tools</b> look up statutes and relief program bulletins.
            </li>
            <li>
              <b>Tract tool</b> reads ACS tenure and the pre-aggregated modeled filings by string GEOID.
            </li>
            <li>
              <b>Equity audit tool</b> runs only after the output exists and is the only tool that reads <span className="mono">audit_*</span>.
            </li>
          </ol>
        </section>

        <section className="glass">
          <header>
            <h2>Guardrails enforced in this frontend</h2>
          </header>
          <div className="grid-auto">
            {GUARDRAILS.map((g) => (
              <div key={g.title} className="glass tight sunken">
                <h3>{g.title}</h3>
                <p className="small" style={{ margin: '4px 0 6px' }}>{g.body}</p>
                <span className="mono small muted">{g.where}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="glass">
          <header>
            <h2>UI route rationale</h2>
          </header>
          <ul style={{ margin: 0, paddingLeft: 18 }} className="stack">
            <li>
              <b>Intake first.</b> A paralegal with a tenant on the phone needs capture, signals and the agent on one screen, so <span className="mono">/</span> is the workspace.
            </li>
            <li>
              <b>The brief is a document.</b> <span className="mono">/brief/:caseId</span> is linkable, printable and exportable so it can go to an attorney as is.
            </li>
            <li>
              <b>Evidence is inspectable.</b> <span className="mono">/evidence-and-relief</span> lets a reviewer check every excluded row instead of trusting a summary.
            </li>
            <li>
              <b>Equity is separate by design.</b> <span className="mono">/equity-and-tracts</span> keeps demographic comparison out of the triage flow and after the output.
            </li>
          </ul>
        </section>

        <section className="glass">
          <header>
            <h2>Bring-your-own-data rules</h2>
          </header>
          <ul style={{ margin: 0, paddingLeft: 18 }} className="stack">
            <li>Load only data you have the right to use, and record its source and license next to the table in this page’s provenance list.</li>
            <li>Keep tenant-identifying information (names, unit numbers, phone numbers, case numbers) out of shared datasets and public repositories. Transcripts and briefs in this app stay in the browser’s local storage unless you export them.</li>
            <li>Mark any synthetic or modeled table as such everywhere it is shown, the way modeled filings are marked here.</li>
            <li>Any added demographic column follows the <span className="mono">audit_*</span> rule: post-output audit only.</li>
          </ul>
          <p className="small muted" style={{ marginTop: 10 }}>Check these against the official challenge data-licensing terms before submission; this list is the frontend’s working summary, not the authoritative rules.</p>
        </section>
      </div>
    </>
  );
}
