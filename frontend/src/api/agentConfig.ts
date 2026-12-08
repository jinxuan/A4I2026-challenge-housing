/**
 * Which agent backend the app talks to. Chosen at runtime on the Provenance page
 * ("Agent connection") and remembered in localStorage; .env values are the defaults.
 *
 *  - mock: deterministic in-browser adapter (fixtures).
 *  - adk:  a running ADK `api_server` (the agent defined in the challenge repo's
 *          agent/ folder). The app creates a session, posts the intake to /run_sse
 *          and reads the `brief` key from session state.
 *  - rest: the custom JSON contract in liveAdapter.ts.
 */
export type AgentMode = 'mock' | 'adk' | 'rest';

export interface AgentConfig {
  mode: AgentMode;
  /** ADK api_server base URL. `/adk` is the dev-server proxy (see vite.config.ts). */
  adkBaseUrl: string;
  /** ADK app name = the agent's folder name. */
  appName: string;
  userId: string;
  restBaseUrl: string;
  /**
   * Engine for real-time captions. `gemini-live` streams microphone audio to the
   * ADK server's /run_live endpoint (default); `browser` uses the Web Speech API.
   * If Gemini Live cannot be reached, a recording falls back to `browser` by itself.
   */
  transcription: TranscriptionEngine;
  /** ADK app (agent folder) whose model is a Gemini Live model. */
  liveAppName: string;
  /** Response modality requested from the live model. Native-audio models need AUDIO; the reply is ignored either way. */
  liveModality: 'AUDIO' | 'TEXT';
}

export type TranscriptionEngine = 'gemini-live' | 'browser';

const LS_KEY = 'hsn.agent.v1';
const env = import.meta.env;

const defaults: AgentConfig = {
  mode: env.VITE_ADK_API_URL?.trim() ? 'adk' : env.VITE_AGENT_API_URL?.trim() ? 'rest' : 'mock',
  adkBaseUrl: env.VITE_ADK_API_URL?.trim() || '/adk',
  appName: env.VITE_ADK_APP_NAME?.trim() || 'agent',
  userId: env.VITE_ADK_USER_ID?.trim() || 'paralegal-01',
  restBaseUrl: env.VITE_AGENT_API_URL?.trim() || '',
  transcription: env.VITE_TRANSCRIPTION_ENGINE === 'browser' ? 'browser' : 'gemini-live',
  liveAppName: env.VITE_ADK_LIVE_APP_NAME?.trim() || 'live_transcriber',
  liveModality: env.VITE_ADK_LIVE_MODALITY === 'TEXT' ? 'TEXT' : 'AUDIO',
};

function read(): AgentConfig {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? { ...defaults, ...(JSON.parse(raw) as Partial<AgentConfig>) } : defaults;
  } catch {
    return defaults;
  }
}

let config = read();
const listeners = new Set<() => void>();

export const agentConfig = {
  get: (): AgentConfig => config,
  set(next: Partial<AgentConfig>): void {
    config = { ...config, ...next };
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(config));
    } catch {
      /* storage full or blocked: keep the in-memory value */
    }
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};
