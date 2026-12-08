/**
 * Adapter for the agent defined in the challenge repo (A4I2026-challenge-housing,
 * agent/): a Python ADK agent served by the stock `adk api_server` (locally, or
 * on Cloud Run / Agent Runtime).
 *
 *   GET  {base}/list-apps                                         → ["<app>", ...]
 *   POST {base}/apps/{app}/users/{user}/sessions/{session}        → create session
 *   POST {base}/run_sse   {app_name,user_id,session_id,new_message} → SSE of ADK events
 *   GET  {base}/apps/{app}/users/{user}/sessions/{session}        → {state:{brief}}
 *
 * The agent writes ONE session-state key, `brief`, holding the Brief JSON
 * contract; adkBrief.ts maps it onto the pages. One ADK session per case, so
 * follow-up questions land in the same conversation.
 *
 * Reference lists (statutes, programs, tracts, explorer search) and the equity
 * audit are not agent calls: they stay on the local adapter. No audit_* value is
 * ever sent to the agent.
 */
import { BOUNDARY_LINES } from '../lib/memo';
import type { AgentTurn, ToolStep, TriageRequest } from '../types';
import { briefFromAgent, parseAgentBrief, stepKind } from './adkBrief';
import type { AgentConfig } from './agentConfig';
import { agentStatus, type NavigatorApi, type TranscribedSegment } from './client';

type Obj = Record<string, unknown>;
interface AdkPart {
  text?: string;
  functionCall?: { name?: string; args?: Obj };
  function_call?: { name?: string; args?: Obj };
  functionResponse?: { name?: string };
  function_response?: { name?: string };
  inlineData?: { mimeType: string; data: string };
}
interface AdkEvent {
  author?: string;
  partial?: boolean;
  content?: { parts?: AdkPart[] };
  actions?: { stateDelta?: Obj; state_delta?: Obj };
  errorMessage?: string;
  error_message?: string;
  error?: string;
}

const enc = encodeURIComponent;
const clean = (base: string) => base.replace(/\/+$/, '');

async function check(res: Response, what: string): Promise<Response> {
  if (!res.ok) throw new Error(`${res.status} ${res.statusText || ''} from ${what}`.trim());
  return res;
}

/** Used by the "Test connection" button. */
export async function testAdkConnection(cfg: AgentConfig): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await check(await fetch(`${clean(cfg.adkBaseUrl)}/list-apps`), '/list-apps');
    const apps = (await res.json()) as unknown;
    const names = Array.isArray(apps) ? apps.map(String) : [];
    return names.includes(cfg.appName)
      ? { ok: true, message: `Connected. App "${cfg.appName}" is available.` }
      : { ok: false, message: `Server answered, but app "${cfg.appName}" is not listed. Available: ${names.join(', ') || 'none'}.` };
  } catch (err) {
    return { ok: false, message: `Could not reach the ADK server: ${err instanceof Error ? err.message : String(err)}` };
  }
}

function describeArgs(args: Obj | undefined): string {
  if (!args) return '';
  return Object.entries(args)
    .map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
    .join(' · ')
    .slice(0, 220);
}

function intakeMessage(req: TriageRequest): string {
  const s = req.signals;
  const lines = [
    `Paralegal intake for ${req.caseId}. Produce the Tenant Stabilization Brief and write it to session state as \`brief\`.`,
    '',
    `Reported 100-block: ${s.block || 'not stated'}`,
    `Hazards noted: ${s.hazards.join(', ') || 'none noted'}`,
    `Hearing: ${s.hearingText || 'not stated'}${s.hearingDays !== null ? ` (${s.hearingDays} day(s) away)` : ''}`,
    `Rent arrears mentioned: ${s.arrears ? 'yes' : 'no'}`,
  ];
  if (s.notes) lines.push(`Paralegal notes: ${s.notes}`);
  lines.push('', 'Transcript of the tenant’s account (paralegal-corrected):', req.transcript);
  for (const d of req.documents ?? []) {
    if (d.content.trim()) lines.push('', `Tenant-provided document "${d.name}" (${d.kind}), extracted text:`, d.content.trim().slice(0, 6000));
  }
  return lines.join('\n');
}

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function createAdkAdapter(cfg: AgentConfig, local: NavigatorApi): NavigatorApi {
  const base = clean(cfg.adkBaseUrl);
  const sessionPath = (id: string) => `${base}/apps/${enc(cfg.appName)}/users/${enc(cfg.userId)}/sessions/${enc(id)}`;
  const sessions = new Set<string>();
  agentStatus.set({ source: 'live', endpoint: `${base} · ${cfg.appName}`, lastError: null, activity: null });

  async function ensureSession(id: string): Promise<void> {
    if (sessions.has(id)) return;
    const res = await fetch(sessionPath(id), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    // A session that already exists (same case re-sent after a reload) is fine.
    if (!res.ok && !(await fetch(sessionPath(id))).ok) throw new Error(`${res.status} creating ADK session`);
    sessions.add(id);
  }

  /** Posts one user message and consumes the event stream. */
  async function run(sessionId: string, parts: AdkPart[]): Promise<{ text: string; steps: ToolStep[]; state: Obj }> {
    await ensureSession(sessionId);
    const res = await check(
      await fetch(`${base}/run_sse`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify({ app_name: cfg.appName, user_id: cfg.userId, session_id: sessionId, new_message: { role: 'user', parts }, streaming: false }),
      }),
      '/run_sse',
    );
    if (!res.body) throw new Error('The ADK server returned no event stream');

    const steps: ToolStep[] = [];
    const state: Obj = {};
    let text = '';
    const handle = (ev: AdkEvent) => {
      const failure = ev.errorMessage ?? ev.error_message ?? ev.error;
      if (failure) throw new Error(`Agent error: ${failure}`);
      Object.assign(state, ev.actions?.stateDelta ?? ev.actions?.state_delta ?? {});
      for (const p of ev.content?.parts ?? []) {
        const call = p.functionCall ?? p.function_call;
        const done = p.functionResponse ?? p.function_response;
        if (call?.name) {
          steps.push({ kind: stepKind(call.name), label: call.name, detail: describeArgs(call.args) || 'Tool call' });
          agentStatus.set({ activity: `Calling ${call.name}` });
        } else if (done?.name) {
          agentStatus.set({ activity: `${done.name} returned` });
        } else if (p.text && !ev.partial) {
          text += p.text;
          agentStatus.set({ activity: 'Writing the reply' });
        }
      }
    };

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    const drain = (final: boolean) => {
      const blocks = buf.split(/\r?\n\r?\n/);
      buf = final ? '' : (blocks.pop() ?? '');
      for (const block of blocks) {
        const data = block
          .split(/\r?\n/)
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).trim())
          .join('');
        if (!data) continue;
        let ev: AdkEvent;
        try {
          ev = JSON.parse(data) as AdkEvent;
        } catch {
          continue; // keep-alive or non-JSON line
        }
        handle(ev);
      }
    };
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        drain(false);
      }
      drain(true);
    } finally {
      agentStatus.set({ activity: null });
    }
    return { text: text.trim(), steps, state };
  }

  async function guarded<T>(live: () => Promise<T>, mock: () => Promise<T>): Promise<T> {
    try {
      const out = await live();
      agentStatus.set({ source: 'live', lastError: null });
      return out;
    } catch (err) {
      agentStatus.set({ source: 'mock-fallback', lastError: err instanceof Error ? err.message : String(err), activity: null });
      return mock();
    }
  }

  return {
    triage: (req) =>
      guarded(
        async () => {
          agentStatus.set({ activity: 'Opening the agent session' });
          const out = await run(req.caseId, [{ text: intakeMessage(req) }]);
          // Session state is the source of truth; the stream's state delta covers servers that omit it.
          let stored: unknown = out.state.brief;
          try {
            const session = (await (await check(await fetch(sessionPath(req.caseId)), 'session')).json()) as { state?: Obj };
            stored = session.state?.brief ?? stored;
          } catch {
            /* keep the delta */
          }
          const raw = parseAgentBrief(stored) ?? parseAgentBrief(out.text);
          const tracts = await local.listTracts(req.metro);
          return briefFromAgent(raw, req, out, tracts, BOUNDARY_LINES);
        },
        () => local.triage(req),
      ),

    followUp: (brief, question, metro) =>
      guarded(
        async (): Promise<AgentTurn> => {
          const out = await run(brief?.caseId ?? `adhoc-${cfg.userId}`, [{ text: question }]);
          return {
            id: `turn-${Date.now().toString(36)}`,
            role: 'agent',
            at: new Date().toISOString(),
            text: out.text || 'The agent returned no text for this question.',
            steps: out.steps.length ? out.steps : undefined,
          };
        },
        () => local.followUp(brief, question, metro),
      ),

    // Audio goes to the agent's multimodal intake; it is not stored by this app.
    transcribeAudio: (audio, filename) =>
      guarded(
        async (): Promise<TranscribedSegment[]> => {
          const out = await run(`transcribe-${Date.now().toString(36)}`, [
            { text: 'Transcribe this recording of a tenant intake verbatim. Return only the transcript text, one sentence per line, with no commentary.' },
            { inlineData: { mimeType: audio.type || 'audio/webm', data: await toBase64(audio) } },
          ]);
          const lines = out.text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
          if (!lines.length) throw new Error('The agent returned no transcript');
          return lines.map((text, i) => ({ t: i * 6, text, confidence: null }));
        },
        () => local.transcribeAudio(audio, filename),
      ),

    searchComplaints: (req) => local.searchComplaints(req),
    listStatutes: (metro) => local.listStatutes(metro),
    listPrograms: () => local.listPrograms(),
    listTracts: (metro) => local.listTracts(metro),
    getEquityAudit: (metro, geoids) => local.getEquityAudit(metro, geoids),
  };
}
