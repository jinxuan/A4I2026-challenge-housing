// Talks to the agent: an ADK api_server, or local fixtures (?agent=fixtures).
// Reads only the session-state key `brief`. Nothing is persisted in the
// browser: uploads are read into memory, sent, and dropped.
import { readBriefFromSession } from "./adapter/brief-adapter.js";

export const DEFAULTS = { agentUrl: "http://127.0.0.1:8000", appName: "", userId: "paralegal-01" };

export function resolveConfig(search = "", fileCfg = {}) {
  const q = new URLSearchParams(search);
  const pick = (param, key) => q.get(param) || fileCfg[key] || DEFAULTS[key];
  return {
    agentUrl: pick("agent", "agentUrl").replace(/\/+$/, ""),
    appName: pick("app", "appName"),
    userId: pick("user", "userId"),
  };
}

export const isFixtures = (cfg) => cfg.agentUrl === "fixtures";

// Accepts a bare Brief, {brief: ...} or an ADK session {state: {brief: ...}}.
export function unwrapBrief(obj) {
  if (!obj || typeof obj !== "object") return null;
  if (obj.state) return readBriefFromSession(obj);
  if ("brief" in obj) return readBriefFromSession({ state: { brief: obj.brief } });
  return "intake" in obj ? obj : null;
}

export const fixturePaths = (letter) => [
  `fixtures/scenario_${letter.toLowerCase()}.json`,
  `fixtures/${letter}.json`,
  `fixtures/brief-${letter}.json`,
];

export async function loadFixture(letter) {
  // The agent lane's fixtures (synced by fixtures/sync.sh) win over our mocks.
  for (const path of fixturePaths(letter)) {
    const res = await fetch(path, { cache: "no-store" });
    if (!res.ok) continue;
    const brief = unwrapBrief(await res.json());
    if (brief) return { brief, source: path };
  }
  throw new Error(`No fixture for scenario ${letter}`);
}

export async function listApps(cfg) {
  const res = await fetch(`${cfg.agentUrl}/list-apps`);
  if (!res.ok) throw new Error(`GET /list-apps → HTTP ${res.status}`);
  return res.json();
}

async function appName(cfg) {
  if (cfg.appName) return cfg.appName;
  const apps = await listApps(cfg);
  if (!apps.length) throw new Error("The api_server lists no apps");
  return apps[0];
}

function fileToPart(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve({ inlineData: { mimeType: file.type || "application/octet-stream", data: String(r.result).split(",")[1] } });
    r.onerror = () => reject(new Error("Could not read an uploaded file"));
    r.readAsDataURL(file);
  });
}

// Runs one intake. Callbacks: onBrief(brief) for every streamed update,
// onText(text) for agent prose (e.g. a follow-up question), onStatus(msg).
export async function runAgent(cfg, { text, files = [], sessionId = null, onBrief, onText, onStatus, onTool, signal }) {
  const base = cfg.agentUrl;
  const app = await appName(cfg);
  const user = encodeURIComponent(cfg.userId);

  if (!sessionId) {
    onStatus?.("Opening a session");
    const res = await fetch(`${base}/apps/${app}/users/${user}/sessions`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", signal,
    });
    if (!res.ok) throw new Error(`Create session → HTTP ${res.status}`);
    sessionId = (await res.json()).id;
  }

  // File names are never sent: they can carry a tenant's name.
  const parts = [];
  if (text?.trim()) parts.push({ text: text.trim() });
  for (const [i, f] of files.entries()) {
    parts.push({ text: `Uploaded document ${i + 1} (${f.type || "file"}).` });
    parts.push(await fileToPart(f));
  }

  onStatus?.("Agent working");
  const res = await fetch(`${base}/run_sse`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify({ appName: app, userId: cfg.userId, sessionId, streaming: false, newMessage: { role: "user", parts } }),
    signal,
  });
  if (!res.ok || !res.body) throw new Error(`POST /run_sse → HTTP ${res.status}`);

  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let lastText = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const chunk = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const data = chunk.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5)).join("");
      if (!data.trim()) continue;
      let ev;
      try { ev = JSON.parse(data); } catch { continue; }
      if (ev.error) throw new Error(`Agent error: ${ev.error}`);
      const delta = ev.actions?.stateDelta || ev.actions?.state_delta;
      if (delta && "brief" in delta) {
        const b = readBriefFromSession({ state: { brief: delta.brief } });
        if (b) onBrief?.(b);
      }
      for (const p of ev.content?.parts || []) {
        if (p.functionCall) onTool?.(p.functionCall.name, "run", p.functionCall.args || {});
        if (p.functionResponse) onTool?.(p.functionResponse.name, "done");
      }
      const t = (ev.content?.parts || []).map((p) => p.text).filter(Boolean).join("");
      if (t && ev.author !== "user" && !ev.partial) { lastText = t; onText?.(t); }
    }
  }

  // The session state is authoritative.
  const s = await fetch(`${base}/apps/${app}/users/${user}/sessions/${sessionId}`, { signal });
  if (!s.ok) throw new Error(`Read session → HTTP ${s.status}`);
  const brief = readBriefFromSession(await s.json());
  if (brief) onBrief?.(brief);
  return { sessionId, brief, lastText };
}
