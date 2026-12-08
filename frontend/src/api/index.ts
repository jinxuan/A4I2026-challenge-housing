import { createAdkAdapter } from './adkAdapter';
import { agentConfig } from './agentConfig';
import { agentStatus, type NavigatorApi } from './client';
import { createLiveAdapter } from './liveAdapter';
import { mockApi } from './mockAdapter';

function build(): NavigatorApi {
  const cfg = agentConfig.get();
  if (cfg.mode === 'adk' && cfg.adkBaseUrl.trim()) return createAdkAdapter(cfg, mockApi);
  if (cfg.mode === 'rest' && cfg.restBaseUrl.trim()) return createLiveAdapter(cfg.restBaseUrl.trim(), mockApi);
  agentStatus.set({ source: 'mock', endpoint: null, lastError: null, activity: null });
  return mockApi;
}

const agentKey = () => {
  const c = agentConfig.get();
  return [c.mode, c.adkBaseUrl, c.appName, c.userId, c.restBaseUrl].join('|');
};
let current = build();
let builtFor = agentKey();
agentConfig.subscribe(() => {
  // Transcription-only changes keep the adapter (and its ADK sessions).
  if (agentKey() === builtFor) return;
  builtFor = agentKey();
  current = build();
});

/**
 * The one API instance the UI uses. It delegates to whichever adapter the
 * "Agent connection" settings select (mock, ADK api_server, or custom REST),
 * so switching backends at runtime needs no page changes.
 */
export const api: NavigatorApi = {
  triage: (req) => current.triage(req),
  followUp: (brief, question, metro) => current.followUp(brief, question, metro),
  searchComplaints: (req) => current.searchComplaints(req),
  listStatutes: (metro) => current.listStatutes(metro),
  listPrograms: () => current.listPrograms(),
  listTracts: (metro) => current.listTracts(metro),
  getEquityAudit: (metro, geoids) => current.getEquityAudit(metro, geoids),
  transcribeAudio: (audio, filename) => current.transcribeAudio(audio, filename),
};

export { agentStatus } from './client';
export { agentConfig } from './agentConfig';
export type { AgentConfig, AgentMode, TranscriptionEngine } from './agentConfig';
export { testAdkConnection } from './adkAdapter';
export type { NavigatorApi, AgentStatus, SearchRequest, TranscribedSegment } from './client';
