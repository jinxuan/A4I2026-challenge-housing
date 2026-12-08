/**
 * Live adapter for the deployed ADK service (Cloud Run / Agent Runtime).
 *
 * Expected JSON contract (see README, "Connecting the deployed agent"):
 *   POST {base}/api/triage            TriageRequest            → Brief
 *   POST {base}/api/followup          {brief, question, metro} → AgentTurn
 *   POST {base}/api/complaints/search SearchRequest            → ScoredComplaint[]
 *   GET  {base}/api/statutes?metro=   → Statute[]
 *   GET  {base}/api/programs          → ReliefProgram[]
 *   GET  {base}/api/tracts?metro=     → TractContext[]
 *   POST {base}/api/equity-audit      {metro, geoids}          → EquityAudit
 *   POST {base}/api/transcribe        multipart "audio"        → TranscribedSegment[]
 *
 * If your service exposes the stock ADK `/run` endpoint instead, adapt `post()`
 * here; no page or component needs to change.
 *
 * Any call that fails falls back to the mock for that call, and the top bar
 * switches to "Mock fallback" so nobody mistakes fixture output for live data.
 */
import { agentStatus, type NavigatorApi } from './client';

export function createLiveAdapter(baseUrl: string, fallback: NavigatorApi): NavigatorApi {
  const base = baseUrl.replace(/\/+$/, '');
  agentStatus.set({ source: 'live', endpoint: base, lastError: null, activity: null });

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${base}${path}`, init);
    if (!res.ok) throw new Error(`${res.status} ${res.statusText} from ${path}`);
    return (await res.json()) as T;
  }
  const post = <T>(path: string, body: unknown) =>
    request<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  async function guarded<T>(live: () => Promise<T>, mock: () => Promise<T>): Promise<T> {
    try {
      const out = await live();
      agentStatus.set({ source: 'live', lastError: null });
      return out;
    } catch (err) {
      agentStatus.set({ source: 'mock-fallback', lastError: err instanceof Error ? err.message : String(err) });
      return mock();
    }
  }

  return {
    triage: (req) => guarded(() => post('/api/triage', req), () => fallback.triage(req)),
    followUp: (brief, question, metro) =>
      guarded(() => post('/api/followup', { brief, question, metro }), () => fallback.followUp(brief, question, metro)),
    searchComplaints: (req) => guarded(() => post('/api/complaints/search', req), () => fallback.searchComplaints(req)),
    listStatutes: (metro) => guarded(() => request(`/api/statutes?metro=${metro}`), () => fallback.listStatutes(metro)),
    listPrograms: () => guarded(() => request('/api/programs'), () => fallback.listPrograms()),
    listTracts: (metro) => guarded(() => request(`/api/tracts?metro=${metro}`), () => fallback.listTracts(metro)),
    // GEOIDs travel as JSON strings in the body, never as numeric query params.
    getEquityAudit: (metro, geoids) =>
      guarded(() => post('/api/equity-audit', { metro, geoids }), () => fallback.getEquityAudit(metro, geoids)),
    transcribeAudio: (audio, filename) =>
      guarded(
        () => {
          const form = new FormData();
          form.append('audio', audio, filename);
          return request('/api/transcribe', { method: 'POST', body: form });
        },
        () => fallback.transcribeAudio(audio, filename),
      ),
  };
}
