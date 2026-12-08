import { useState, useSyncExternalStore } from 'react';
import { agentConfig, testAdkConnection, type AgentMode } from '../api';
import { dataStatus } from '../api/complaintSource';
import { NYC_311_DATASET } from '../api/nycOpenData';
import { Badge, Callout, Info } from '../components/ui';
import { mapsConfig } from '../lib/googleMaps';
import { useCase } from '../state/CaseContext';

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

/** Configuration: everything the user can change. What the data is lives on the Provenance page. */
export default function Settings() {
  const { agent, metro } = useCase();
  const data = useSyncExternalStore(dataStatus.subscribe, dataStatus.get);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>
            Settings
            <Info label="About settings">Connections and sources this app uses: the agent, live transcription, the map provider and the New York 311 source. Choices are saved in this browser only.</Info>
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
            <h2>
              New York 311 source
              <Info label="About the New York 311 source">
                Only a street name and a 100-block house-number pattern are sent. The tenant’s exact address, unit and transcript never leave the browser. Returned addresses are masked to the 100-block before display. The dataset has no census tract or violation count. Tracts resolve only for blocks the app already knows; violation counts show as n/a. Match scores on live rows are keyword overlap, not vector similarity. Embedding search needs the backend. Live data has no planted <span className="mono">DECOY-*</span> rows. Switch to fixture rows to demonstrate the decoy filter. Tract metrics, the equity audit, statutes summaries and relief programs are still fixtures. Optional: set <span className="mono">VITE_NYC_OPEN_DATA_APP_TOKEN</span> to raise the anonymous rate limit.
              </Info>
            </h2>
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
          {data.source === 'fixture-fallback' && (
            <div style={{ marginTop: 10 }}>
              <Callout tone="amber" title="NYC Open Data could not be reached">
                <span className="mono">{data.error}</span>. Fixture rows are shown until it responds.
              </Callout>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
