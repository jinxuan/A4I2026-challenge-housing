// Simple homepage: the README use case in one column. Story in, brief out,
// follow-ups in the same session. State is in memory only.
import { toPages, MISSING } from "./adapter/brief-adapter.js";
import { resolveConfig, isFixtures, loadFixture, runAgent } from "./agent-client.js";
import { CASES, byId } from "./cases.js";

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const usd = (v) => (typeof v === "number" ? `$${v.toLocaleString("en-US")}` : MISSING);

const cfg = resolveConfig(location.search, window.MN_CONFIG || {});
const params = new URLSearchParams(location.search);
const state = { sessionId: null, brief: null, turns: [], files: [], busy: false };

$("agentUrl").textContent = isFixtures(cfg) ? "fixtures (offline)" : cfg.agentUrl;
const README_Q = CASES.filter((c) => c.group === "README" && c.after);
$("chips").innerHTML = README_Q.map((c) => `<button class="chip" data-q="${esc(c.input)}">${esc(c.input)}</button>`).join("");

// ?case=TC-x prefills the story (and, for a README follow-up, the question)
const pre = byId(params.get("case") || "");
if (pre) {
  let root = pre;
  while (root.after) root = byId(root.after);
  $("story").value = root.input;
  if (pre.after) { $("ask").value = pre.input; $("status").textContent = `Case ${pre.id}: run ${root.id} first with "Get brief", then ask.`; }
}

// ---------------------------------------------------------------- render
function render() {
  $("sid").textContent = state.sessionId || "none";
  $("chat").innerHTML = state.turns.length ? `<h2>Conversation</h2>${state.turns.map((t) =>
    t.who === "you" ? `<p class="you"><span>${esc(t.text)}</span></p>` : `<div class="agent">${esc(t.text)}</div>`).join("<div style='height:8px'></div>")}` : "";
  $("brief").innerHTML = state.brief ? briefHtml(toPages(state.brief)) : "";
  $("followups").hidden = !state.sessionId && !state.brief;
  for (const b of document.querySelectorAll("#go, #send")) b.disabled = state.busy;
}

const STATUS = { eligible: ["Eligible", ""], ineligible: ["Not eligible", "no"], pending_documents: ["Needs a document", "wait"], pending_income: ["Needs income check", "wait"] };

function briefHtml(p) {
  const t = p.triage, c = p.corroboration, m = p.matches, b = p.brief;
  const h = p.caseInfo.hearingInHours;
  const clock = typeof h === "number" ? (h < 48 ? `${Math.round(h)} hours to the hearing` : `${Math.ceil(h / 24)} days to the hearing`) : "Hearing date: not found in the data";
  const urgent = typeof h === "number" && h <= 72;
  const band = p.caseInfo.clockBand;
  const now = band ? b.nextSteps[band] : [];
  const strengthText = { strong: "Strong: an open record on the same block matches the story.", moderate: "Moderate: matches in the same tract only, or weaker matches.", none: "None found. That is a reason to look harder, not proof that nothing is wrong.", pending: "Still searching…" }[c.strength.level] || c.strength.level;
  return `
  <h2>The brief ${p.provisional ? '<span class="pill wait">still assembling</span>' : ""}</h2>
  <div class="box">
    <div class="clock ${urgent ? "urgent" : ""}">${esc(clock)}</div>
    <p class="muted">${esc(p.caseInfo.block)} · ${esc(p.caseInfo.borough)} · tract <span class="mono">${esc(t.tract)}</span>${p.caseInfo.flagForAttorney ? ' · <span class="pill wait">flagged for the attorney</span>' : ""}</p>
    <p>${esc(t.summary)}</p>
    ${t.hazards.length ? `<p>${t.hazards.map((x) => `<span class="pill red">${esc(x)}</span>`).join(" ")}</p>` : ""}
    ${now.length ? `<h3>Do now</h3><ul>${now.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
  </div>

  <h2>City records on the block (311)</h2>
  <div class="box">
    <p><b>Evidence strength:</b> ${esc(strengthText)}</p>
    ${c.kept.length ? `<table><thead><tr><th>Record</th><th>Block</th><th>What the city recorded</th></tr></thead><tbody>
      ${c.kept.map((k) => `<tr><td class="mono">${esc(k.requestId)}</td><td>${esc(k.blockAddress)}</td><td>${esc(k.complaintType)}<br><span class="muted">${esc(k.inspectionStatus)}${k.weak ? " · weak match" : ""}</span></td></tr>`).join("")}</tbody></table>`
      : `<p>${esc(c.emptyMessage)}</p>`}
    <p class="muted">${esc(c.scopeNote)}</p>
    ${c.thrown.length ? `<details><summary>Thrown back: ${c.thrown.length} records that looked relevant but don't count</summary><table><thead><tr><th>Record</th><th>Why not</th></tr></thead><tbody>
      ${c.thrown.map((x) => `<tr><td class="mono">${esc(x.requestId)}</td><td>${esc(x.reason)}</td></tr>`).join("")}</tbody></table></details>` : ""}
  </div>

  <h2>Law</h2>
  <div class="box">${m.procedureFlags.length ? `<p><span class="pill wait">possible procedure defense</span> ${m.procedureFlags.map(esc).join("; ")}</p>` : ""}
    ${m.statutes.length ? m.statutes.map((s) => `<h3><span class="mono">${esc(s.id)}</span> ${esc(s.title)}</h3><p class="muted mono" style="white-space:normal">${esc(s.citation)}</p><p>${esc(s.protection)}</p>${s.appliesBecause ? `<p><b>Why here:</b> ${esc(s.appliesBecause)}</p>` : ""}`).join("") : "<p>No statute matched yet.</p>"}</div>

  <h2>Relief funds</h2>
  <div class="box"><table><tbody>${m.funds.map((f) => `<tr><td><span class="pill ${STATUS[f.status]?.[1] ?? "no"}">${esc(STATUS[f.status]?.[0] ?? f.status)}</span></td>
    <td><b>${esc(f.program)}</b> <span class="mono">${esc(f.id)}</span><br><span class="muted">${esc(f.why)}</span></td><td style="white-space:nowrap">up to ${usd(f.maxUsd)}</td></tr>`).join("")}</tbody></table>
    <p class="muted" style="margin-top:8px">Status is decided by rules from the program bulletins, not by the model.</p></div>

  <h2>Before the hearing</h2>
  <div class="box">${[["days_0_3", "0–3 days"], ["days_4_14", "4–14 days"], ["days_15_plus", "15+ days"]].map(([k, l]) =>
    b.nextSteps[k].length ? `<h3>${l}${band === k ? ' <span class="pill red">now</span>' : ""}</h3><ul>${b.nextSteps[k].map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "").join("") || "<p>No steps listed.</p>"}
    ${b.attorneyOptions.length ? `<h3>Options for the attorney</h3><ul>${b.attorneyOptions.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
    ${b.fallback.needed && b.fallback.draft311 ? `<h3>Drafted 311 complaint (not filed)</h3><p class="agent">${esc(b.fallback.draft311)}</p>` : ""}</div>

  <h2>The neighbourhood</h2>
  <div class="box"><table><tbody>${p.tract.rows.map((r) => `<tr><td>${esc(r.label)}</td><td style="text-align:right"><b>${esc(r.value)}</b></td></tr>`).join("")}</tbody></table>
    ${p.tract.silentDistress ? `<p style="margin-top:8px">${esc(p.tract.silentDistressNote)}</p>` : ""}
    ${b.equityNote ? `<p class="muted" style="margin-top:8px">${esc(b.equityNote)}</p>` : ""}</div>

  ${b.memoMarkdown ? `<h2>Memo for the attorney</h2><div class="box memo"><span class="draft">${esc(b.draftLabel)}</span>${md(b.memoMarkdown.replace(/^\s*\**DRAFT for paralegal review\**\.?\s*\n?/i, ""))}</div>` : ""}

  <h2>What this cannot prove</h2>
  <div class="boundary">${esc(b.evidenceBoundary)}</div>`;
}

function md(src) {
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`(.+?)`/g, "<code>$1</code>");
  const out = []; let list = null;
  for (const line of String(src).split("\n")) {
    const li = line.match(/^\s*[-*]\s+(.*)/);
    if (li) { (list ||= []).push(`<li>${inline(li[1])}</li>`); continue; }
    if (list) { out.push(`<ul>${list.join("")}</ul>`); list = null; }
    const h = line.match(/^(#{1,3})\s+(.*)/);
    if (h) out.push(`<h3>${inline(h[2])}</h3>`);
    else if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  if (list) out.push(`<ul>${list.join("")}</ul>`);
  return out.join("");
}

// ---------------------------------------------------------------- run
async function send(text) {
  if (state.busy) return;
  if (!text.trim() && !state.files.length) { $("status").textContent = "Type the story first."; return; }
  state.busy = true;
  state.turns.push({ who: "you", text: text.trim() || "(document)" });
  $("status").textContent = "Working…";
  render();
  try {
    if (isFixtures(cfg)) {
      const letter = (params.get("case") || "").match(/^TC-([A-F])$/)?.[1];
      if (!letter) throw new Error("Fixtures mode needs ?case=TC-A … TC-F");
      state.brief = (await loadFixture(letter)).brief;
      state.sessionId = "fixtures";
      state.turns.push({ who: "agent", text: "(fixture brief loaded)" });
    } else {
      const files = state.files;
      state.files = [];
      $("file").value = "";
      let reply = "";
      const res = await runAgent(cfg, {
        text, files, sessionId: state.sessionId,
        onBrief: (b) => { state.brief = b; render(); },
        onText: (t) => { reply = t; },
        onStatus: (s) => { $("status").textContent = `${s}…`; },
      });
      state.sessionId = res.sessionId;
      state.turns.push({ who: "agent", text: reply || (res.brief ? "Brief ready below." : "(no reply)") });
    }
    $("status").textContent = "";
  } catch (e) {
    state.turns.push({ who: "agent", text: `Error: ${e.message} (agent URL tried: ${cfg.agentUrl}). Nothing above came from this attempt. Override with ?agent=<url>.` });
    $("status").textContent = "";
  } finally {
    state.busy = false;
    render();
  }
}

$("go").onclick = () => { if (state.sessionId) { state.sessionId = null; state.brief = null; state.turns = []; } send($("story").value); };
$("send").onclick = () => { const v = $("ask").value; $("ask").value = ""; send(v); };
$("newCase").onclick = () => { Object.assign(state, { sessionId: null, brief: null, turns: [], files: [] }); $("story").value = ""; $("file").value = ""; $("status").textContent = ""; render(); };
$("example").onclick = () => { $("story").value = byId("TC-R0").input; };
$("file").onchange = (e) => { state.files = [...e.target.files]; };
$("chips").onclick = (e) => { const b = e.target.closest("[data-q]"); if (b) { $("ask").value = b.dataset.q; } };
render();
