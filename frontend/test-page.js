// Chain-test page: runs turns against an ADK api_server and logs every
// functionCall / functionResponse, then checks the session's final `brief`.
// Nothing is stored; the session lives on the agent server only.
import { readBriefFromSession } from "./adapter/brief-adapter.js";
import { allChecks, toolKind, unwrapResponse } from "./checks.js";

const DEFAULT_URL = "https://before-monday-agent-ftebm5hpdq-uc.a.run.app";
const q = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const USER = "chain-test";

$("url").value = q.get("agent") || DEFAULT_URL;
$("app").value = q.get("app") || "monday_navigator";

const README = [
  ["Thursday 3:40pm intake", "A mother of two arrives with a three-day nonpayment notice on the 2700 block of Decatur Ave in the Bronx. The radiators have been ice cold for two weeks and water from upstairs is dripping near the kitchen fuse box. Court is Monday at 9am. Income at or below 200% FPL."],
  ["Q1 complaints", "Find open residential complaints near this block that match heat loss or water intrusion."],
  ["Q2 excluded boiler", "Why did you exclude that boiler shutdown complaint?"],
  ["Q3 statute", "Which statute covers the habitability defense?"],
  ["Q4 fund", "Which fund fits, and does it need an open case?"],
  ["Q5 tract vs metro", "How do eviction pressure and rent burden in this tract compare with the metro?"],
  ["Q6 Equity Audit", "Equity Audit: where might 311 under-reporting blind us?"],
  ["Q7 memo", "Draft the intake memo."],
];

// PLAN.md "Scenarios" inputs. F adds a block so the agent doesn't stop to ask.
const PLAN = {
  A: ["Mold on the bathroom ceiling, leak from upstairs, son coughing. 2700 Block Decatur Ave, Bronx. Income at or below 200% FPL. Hearing Monday 9am."],
  B: ["No heat, never called 311. Queens, census tract 36081086500. Income at or below 200% FPL."],
  C: ["No hot water, boiler room locked. 1300 Block St Nicholas Ave, Manhattan. Income at or below 200% FPL."],
  D: ["Emergency boiler shutdown, ceiling leak.", "Search without a block."],
  E: ["A ground-floor shop tenant on a commercial lease has a leak. 2700 Block Decatur Ave, Bronx."],
  F: ["A 3-day rent notice for a nonpayment case. Hearing in 48 hours. No hazards. 2700 Block Decatur Ave, Bronx. Income at or below 200% FPL."],
};

let sessionId = null;
let busy = false;
const results = []; // one entry per checked turn, for the summary (and for reading from devtools)
window.__chainResults = results;

const base = () => $("url").value.trim().replace(/\/+$/, "");
const app = () => $("app").value.trim();

async function newSession() {
  const res = await fetch(`${base()}/apps/${app()}/users/${USER}/sessions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  if (!res.ok) throw new Error(`create session → HTTP ${res.status}`);
  sessionId = (await res.json()).id;
  $("sid").textContent = sessionId;
  return sessionId;
}

async function readSessionBrief() {
  const res = await fetch(`${base()}/apps/${app()}/users/${USER}/sessions/${sessionId}`);
  if (!res.ok) throw new Error(`read session → HTTP ${res.status}`);
  return readBriefFromSession(await res.json());
}

// ---------------------------------------------------------------- one turn
async function runTurn(label, text, checkAs) {
  if (!sessionId) await newSession();
  const box = document.createElement("div");
  box.className = "turn";
  box.innerHTML = `<div class="head">${esc(label)} <span class="times"></span></div><div class="say">${esc(text)}</div><div class="events">running…</div>`;
  $("log").prepend(box);

  const t0 = performance.now();
  let tFirst = null;
  const toolEvents = []; // {kind, name, id, args|response, at}
  const callAt = {};
  let reply = "";
  let error = "";

  try {
    const res = await fetch(`${base()}/run_sse`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify({ appName: app(), userId: USER, sessionId, streaming: false, newMessage: { role: "user", parts: [{ text }] } }),
    });
    if (!res.ok || !res.body) throw new Error(`run_sse → HTTP ${res.status}`);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
        const data = chunk.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5)).join("");
        if (!data.trim()) continue;
        let ev; try { ev = JSON.parse(data); } catch { continue; }
        const at = Math.round(performance.now() - t0);
        if (tFirst === null) tFirst = at;
        if (ev.error) throw new Error(`agent error: ${ev.error}`);
        for (const p of ev.content?.parts || []) {
          if (p.functionCall) {
            const c = p.functionCall;
            callAt[c.id] = at;
            toolEvents.push({ kind: "call", name: c.name, id: c.id, args: c.args, at });
          } else if (p.functionResponse) {
            const r = p.functionResponse;
            toolEvents.push({ kind: "response", name: r.name, id: r.id, response: r.response, at, ms: callAt[r.id] !== undefined ? at - callAt[r.id] : null });
          } else if (p.text && ev.author !== "user" && !ev.partial) {
            reply = reply ? `${reply}\n\n${p.text}` : p.text;
          }
        }
        box.querySelector(".events").innerHTML = renderEvents(toolEvents) + `<div class="times">${at} ms…</div>`;
      }
    }
  } catch (e) {
    error = e.message;
  }
  const total = Math.round(performance.now() - t0);

  let brief = null;
  try { brief = await readSessionBrief(); } catch (e) { error ||= e.message; }
  const checks = allChecks(checkAs || null, brief, { replyText: reply, toolEvents });
  results.push({ label, checkAs, sessionId, tFirst, total, error, checks, tools: toolEvents.filter((e) => e.kind === "call").map((e) => e.name) });

  box.querySelector(".times").textContent = `· first event ${tFirst ?? "—"} ms · total ${total} ms · session ${sessionId}`;
  box.querySelector(".events").innerHTML =
    renderEvents(toolEvents) +
    (error ? `<p class="err">Error: ${esc(error)}</p>` : "") +
    `<div><b>Agent reply</b></div><div class="reply">${esc(reply || "(no text reply)")}</div>` +
    renderChecks(checkAs, checks) +
    `<details><summary>Raw brief JSON${brief ? "" : " (none in session state)"}</summary><pre>${esc(JSON.stringify(brief, null, 2))}</pre></details>`;
  renderSummary();
  return { brief, checks };
}

// ---------------------------------------------------------------- rendering
function renderEvents(evs) {
  if (!evs.length) return '<p class="times">No tool calls yet.</p>';
  const rows = evs.map((e) => {
    const tag = `<span class="tag ${toolKind(e.name) === "MCP" ? "mcp" : ""}">${toolKind(e.name)}</span>`;
    const body = e.kind === "call" ? JSON.stringify(e.args) : summarize(e.name, e.response);
    return `<tr><td class="n">${e.at}</td><td>${e.kind === "call" ? "→ call" : "← response"}</td><td class="mono">${esc(e.name)}</td><td>${tag}</td>
      <td class="n">${e.kind === "response" ? (e.ms ?? "—") + " ms" : ""}</td><td class="mono">${esc(body.slice(0, 220))}${body.length > 220 ? "…" : ""}</td></tr>`;
  }).join("");
  const details = evs.filter((e) => e.kind === "response").map(responseDetail).join("");
  return `<table><thead><tr><th>t (ms)</th><th></th><th>tool</th><th>via</th><th>elapsed</th><th>args / response</th></tr></thead><tbody>${rows}</tbody></table>${details}`;
}

function summarize(name, resp) {
  const r = unwrapResponse(resp);
  if (name === "search_block_evidence" && r?.top) return `rows_returned=${r.rows_returned ?? r.top.length}, top ${r.top.length}`;
  return JSON.stringify(r) ?? "";
}

function responseDetail(e) {
  const r = unwrapResponse(e.response);
  if (e.name === "search_block_evidence") {
    const rows = r?.top ?? r?.rows ?? (Array.isArray(r) ? r : []);
    if (!rows.length) return `<p class="times">search_block_evidence @${e.at} ms: no rows.</p>`;
    return `<details open><summary>search_block_evidence @${e.at} ms · ${rows.length} rows</summary><table><thead><tr><th>request_id</th><th>block_address</th><th>cosine_distance</th><th>eligible</th><th>exclusion_reason</th><th>scope</th></tr></thead><tbody>
      ${rows.map((x) => `<tr class="${String(x.request_id).startsWith("DECOY-") ? "decoy" : ""}"><td class="mono">${esc(x.request_id)}</td><td>${esc(x.block_address)}</td>
        <td class="n">${typeof x.cosine_distance === "number" ? x.cosine_distance.toFixed(4) : esc(x.cosine_distance ?? x.distance ?? "")}</td><td>${esc(x.eligible)}</td><td>${esc(x.exclusion_reason ?? "")}</td><td>${esc(x.scope ?? "")}</td></tr>`).join("")}</tbody></table></details>`;
  }
  if (e.name === "get_tract_context") {
    const t = Array.isArray(r) ? r[0] : r;
    if (!t || typeof t !== "object") return `<p class="times">get_tract_context @${e.at} ms: ${esc(JSON.stringify(r))}</p>`;
    const keys = ["census_tract_geoid", "county_name", "severe_rent_burden_rate", "rent_burden_pctile_in_metro", "annual_filings_modeled", "filing_rate_pctile_in_metro", "open_residential_311_count", "silent_distress_flag", "provenance_note"];
    return `<details open><summary>get_tract_context @${e.at} ms</summary><table><tbody>${keys.filter((k) => k in t).map((k) => `<tr><th>${k}</th><td>${esc(t[k])}</td></tr>`).join("")}</tbody></table></details>`;
  }
  return "";
}

function renderChecks(letter, checks) {
  const title = letter ? `Checks: scenario ${letter} + generic` : "Checks: generic";
  return `<div><b>${title}</b></div><table><tbody>${checks.map((c) =>
    `<tr><td class="${c.pass === true ? "pass" : c.pass === false ? "fail" : "na"}">${c.pass === true ? "PASS" : c.pass === false ? "FAIL" : "n/a"}</td><td>${esc(c.name)}</td><td class="mono">${esc(c.detail)}</td></tr>`).join("")}</tbody></table>`;
}

function renderSummary() {
  const n = results.length;
  const failed = results.filter((r) => r.error || r.checks.some((c) => c.pass === false));
  $("summary").innerHTML = n ? `${n} turns checked · <span class="${failed.length ? "fail" : "pass"}">${failed.length ? `${failed.length} with failures` : "all pass"}</span>` : "";
}

// ---------------------------------------------------------------- controls
async function guard(fn) {
  if (busy) return;
  busy = true;
  document.querySelectorAll("button").forEach((b) => (b.disabled = true));
  try { await fn(); } catch (e) { alert(e.message); } finally {
    busy = false;
    document.querySelectorAll("button").forEach((b) => (b.disabled = false));
  }
}

async function runReadme(upTo = README.length) {
  await newSession();
  for (const [label, text] of README.slice(0, upTo)) await runTurn(`README · ${label}`, text, null);
}
async function runPlan(letter) {
  await newSession();
  const turns = PLAN[letter];
  for (const [i, text] of turns.entries()) {
    // D is checked after each turn; the others after their single turn.
    await runTurn(`PLAN ${letter}${turns.length > 1 ? ` · turn ${i + 1}` : ""}`, text, letter);
  }
}

$("readmeBtns").innerHTML = README.map(([l], i) => `<button data-readme="${i}" title="Runs turns 1..${i + 1} in a new session">${i + 1}. ${esc(l)}</button>`).join(" ");
$("planBtns").innerHTML = Object.keys(PLAN).map((k) => `<button data-plan="${k}">${k}</button>`).join(" ");

document.addEventListener("click", (ev) => {
  const t = ev.target.closest("button");
  if (!t) return;
  if (t.id === "newSession") guard(newSession);
  else if (t.id === "readmeAll") guard(() => runReadme());
  else if (t.dataset.readme) {
    const i = Number(t.dataset.readme);
    // Same session, in order: turn i continues the current README session if it is next; otherwise replay 1..i.
    guard(async () => {
      if (i === 0 || !sessionId) return runReadme(i + 1);
      return runTurn(`README · ${README[i][0]}`, README[i][1], null);
    });
  }
  else if (t.dataset.plan) guard(() => runPlan(t.dataset.plan));
  else if (t.id === "planAll") guard(async () => { for (const k of Object.keys(PLAN)) await runPlan(k); });
  else if (t.id === "send") guard(() => runTurn("Ad-hoc", $("free").value, $("freeAs").value || null));
  else if (t.id === "clearLog") { $("log").innerHTML = ""; results.length = 0; renderSummary(); }
});
