import type {
  AgentSource,
  AgentTurn,
  Brief,
  EquityAudit,
  Geoid,
  IntakeSignals,
  MetroId,
  ReliefProgram,
  ScoredComplaint,
  Statute,
  TractContext,
  TriageRequest,
} from '../types';

export interface SearchRequest {
  metro: MetroId;
  transcript: string;
  signals: IntakeSignals;
}

export interface TranscribedSegment {
  t: number;
  text: string;
  confidence: number | null;
}

/**
 * The single seam between UI and backend. Pages import `api` from ./index and
 * never know whether the mock or the live ADK adapter is behind it.
 *
 * Note what is NOT here: no method takes audit_* as input, and only
 * `getEquityAudit` returns it.
 */
export interface NavigatorApi {
  /** Multi-step triage: embed → vector search → hard filters → statute → relief → tract → memo. */
  triage(req: TriageRequest): Promise<Brief>;
  /** Follow-up turn in the same case. */
  followUp(brief: Brief | null, question: string, metro: MetroId): Promise<AgentTurn>;
  /** Every loaded 311 row for the metro, scored and labelled (corroborated / excluded + why). */
  searchComplaints(req: SearchRequest): Promise<ScoredComplaint[]>;
  listStatutes(metro: MetroId): Promise<Statute[]>;
  listPrograms(): Promise<ReliefProgram[]>;
  listTracts(metro: MetroId): Promise<TractContext[]>;
  /** POST-OUTPUT ONLY. The sole endpoint that reads audit_* columns. */
  getEquityAudit(metro: MetroId, geoids: Geoid[]): Promise<EquityAudit>;
  transcribeAudio(audio: Blob, filename: string): Promise<TranscribedSegment[]>;
}

/* Tiny observable so the top bar can show which adapter actually answered. */
export interface AgentStatus {
  source: AgentSource;
  endpoint: string | null;
  lastError: string | null;
  /** What the live agent is doing right now (streamed tool calls), or null. */
  activity: string | null;
}

let status: AgentStatus = { source: 'mock', endpoint: null, lastError: null, activity: null };
const listeners = new Set<() => void>();

export const agentStatus = {
  get: (): AgentStatus => status,
  set(next: Partial<AgentStatus>): void {
    status = { ...status, ...next };
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};
