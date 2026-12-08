// Monday Navigator front end. Static, no build step.
// State lives in memory only: no localStorage, no cookies, no uploads kept.
import { toPages, STEPS, MISSING } from "./adapter/brief-adapter.js";
import { resolveConfig, isFixtures, loadFixture, runAgent, listApps } from "./agent-client.js";
import { DEMO, byLetter } from "./scenarios.js";
import { EQUITY_ROWS, EQUITY_PROVENANCE } from "./equity-summary.js";

const $ = (sel) => document.querySelector(sel);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pct = (v, d = 1) => (typeof v === "number" ? `${(v * 100).toFixed(d)}%` : MISSING);
const num = (v) => (typeof v === "number" ? v.toLocaleString("en-US") : MISSING);
const usd = (v) => (typeof v === "number" ? `$${v.toLocaleString("en-US")}` : MISSING);
const fmtWhen = (iso) => { const d = Date.parse(iso || ""); return Number.isNaN(d) ? MISSING : new Date(d).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const state = {
  cfg: resolveConfig(location.search, window.MN_CONFIG || {}),
  letter: null,
  brief: null,
  agentText: "",
  status: "",
  error: "",
  running: false,
  sessionId: null,
  transcript: "",
  files: [],
  filter: "all",
  menuOpen: false,
  recognizer: null,
  dictLang: "en-US",
  tracts: null,
  apps: null,
};
const pages = () => toPages(state.brief || {}, { caseLetter: state.letter });

// ---------------------------------------------------------------- routing
const STEP_ROUTES = STEPS.map((s) => s.id);
const route = () => (location.hash.replace(/^#\//, "") || "caseload").split("?")[0];
window.addEventListener("hashchange", () => { state.menuOpen = false; render(); $("#main").focus(); });

function go(r) { location.hash = `#/${r}`; }

// ---------------------------------------------------------------- shell
function renderShell(p) {
  const r = route();
  const hasCase = state.letter || state.brief;
  $("#stepsNav").innerHTML = p.steps.map((s, i) => {
    const mark = !hasCase ? i + 1 : s.status === "done" ? "✓" : s.status === "running" ? "" : s.status === "skipped" ? "–" : i + 1;
    return `<a href="#/${s.id}" data-route="${s.id}" class="${r === s.id ? "active" : ""}">
      <span aria-hidden="true">${["◉", "◈", "≡", "▦", "✓", "▤"][i]}</span>${esc(s.label)}
      <span class="st ${hasCase ? s.status : ""}" aria-label="${esc(s.status)}">${mark}</span></a>`;
  }).join("");
  document.querySelectorAll(".nav a[data-route]").forEach((a) => a.classList.toggle("active", a.dataset.route === r));
  const mode = isFixtures(state.cfg) ? "Fixtures (offline demo)" : `ADK · ${state.cfg.agentUrl}`;
  $("#modeTag").innerHTML = `<span class="pill ${isFixtures(state.cfg) ? "amber" : "blue"}">${esc(mode)}</span>`;
  $("#sideMode").textContent = isFixtures(state.cfg) ? "Fixture agent" : "Live agent";
}

function hoursLeft(p) {
  const at = Date.parse(state.brief?.intake?.hearing_at || "");
  if (!Number.isNaN(at)) return Math.max(0, (at - Date.now()) / 36e5);
  return p.caseInfo.hearingInHours;
}

function ring(hours) {
  const known = typeof hours === "number";
  const days = known ? Math.ceil(hours / 24) : null;
  const urgent = known && hours <= 72;
  const frac = known ? Math.max(0.04, Math.min(1, 1 - hours / (14 * 24))) : 0;
  const c = 2 * Math.PI * 18;
  return `<svg class="ring" viewBox="0 0 44 44" role="img" aria-label="${known ? `${days} days to hearing` : "Hearing date not found"}">
    <circle cx="22" cy="22" r="18" fill="none" stroke="#e3e7e5" stroke-width="4"/>
    <circle cx="22" cy="22" r="18" fill="none" stroke="${urgent ? "var(--red)" : "var(--accent)"}" stroke-width="4"
      stroke-dasharray="${c * frac} ${c}" transform="rotate(-90 22 22)" stroke-linecap="round"/>
    <text x="22" y="26" text-anchor="middle">${known ? (hours < 48 ? `${Math.round(hours)}h` : `${days}d`) : "?"}</text></svg>`;
}

function caseBar(p) {
  if (!state.letter && !state.brief) {
    return `<div class="casebar"><div><div class="who">No case open</div><div class="sub">Pick a demo scenario or start a new intake.</div></div>
      <div class="right"><button class="btn small" data-act="menu">Switch case</button></div>${caseMenu()}</div>`;
  }
  const c = p.caseInfo;
  const h = hoursLeft(p);
  const known = typeof h === "number";
  const when = fmtWhen(state.brief?.intake?.hearing_at);
  const badge = known
    ? `<span class="pill ${h <= 72 ? "red" : "grey"}">● ${h < 48 ? `${Math.round(h)} hours` : `${Math.ceil(h / 24)} days`} to hearing</span>`
    : `<span class="pill grey">Hearing: ${MISSING}</span>`;
  return `<div class="casebar">${ring(h)}
    <div><div class="who">${esc(c.tenantLabel)} · ${esc(c.caseId)}</div>
      <div class="sub">${esc(c.block)} · ${esc(c.borough)} · Hearing ${esc(when)}</div></div>
    <div class="right">${p.provisional ? '<span class="pill amber">Provisional: still assembling</span>' : ""}${c.flagForAttorney ? '<span class="pill amber">Flagged for attorney</span>' : ""}${badge}
      <button class="btn small" data-act="menu" aria-expanded="${state.menuOpen}">Switch case</button></div>${caseMenu()}</div>`;
}

function caseMenu() {
  if (!state.menuOpen) return "";
  return `<div class="menu" role="menu">${DEMO.map((s) =>
    `<button role="menuitem" data-case="${s.letter}"><b>${s.tenantLabel}</b> · ${esc(s.caseId)} — ${esc(s.title)}<br><span class="muted">${esc(s.where)}</span></button>`).join("")}
    <button role="menuitem" data-act="newcase"><b>New intake</b> (live agent)</button></div>`;
}

function stepHead(i, title, lede, next) {
  const n = STEPS[i + 1];
  return `<div class="pagehead"><div><div class="eyebrow">Step ${i + 1} of 6</div><h1>${title}</h1><p class="lede">${lede}</p></div>
    ${n && next !== false ? `<a class="btn primary noprint" href="#/${n.id}">Continue to ${esc(n.label.toLowerCase())} →</a>` : ""}</div>`;
}

// ---------------------------------------------------------------- pages
function pageCaseload() {
  const today = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  return `<div class="pagehead"><div><div class="eyebrow">${esc(today)}</div><h1>Caseload</h1>
    <p class="lede">Demo scenarios A–F. Each one is a family's intake as a paralegal would type it. Open one, run the agent, and the brief fills in step by step.</p></div>
    <button class="btn primary" data-act="newcase">+ New intake</button></div>
  <div class="grid g4" style="margin-bottom:16px">
    ${stat("Demo scenarios", "6", "A–F, from the build plan")}
    ${stat("Negative cases", "2", "D (no block) and E (commercial)")}
    ${stat("Silent-distress tracts", "45", "high need, 0 open 311s")}
    ${stat("Agent", isFixtures(state.cfg) ? "Fixtures" : "Live", isFixtures(state.cfg) ? "offline mock briefs" : esc(state.cfg.agentUrl))}
  </div>
  <div class="grid g2">
    <div class="card"><h2>Where the scenarios sit</h2>${mapSvg({ marks: DEMO.filter((s) => s.geoid) })}${mapLegend()}</div>
    <div class="grid" style="align-content:start">${DEMO.map((s) => `
      <div class="card scen ${state.letter === s.letter ? "current" : ""}" data-case="${s.letter}" tabindex="0" role="button" aria-label="Open ${s.tenantLabel}">
        <div style="display:flex;gap:10px;align-items:center"><span class="letter">${s.letter}</span>
          <div><b>${s.tenantLabel}</b> · <span class="mono">${s.caseId}</span><div class="muted" style="font-size:13px">${esc(s.where)}</div></div></div>
        <div>${esc(s.title)}</div></div>`).join("")}</div>
  </div>`;
}

function stat(k, v, d, alert = false) {
  return `<div class="card stat ${alert ? "alert" : ""}"><div class="k">${esc(k)}</div><div class="v">${v}</div><div class="d">${d}</div></div>`;
}

function pageTriage(p) {
  const t = p.triage;
  const s = state.letter ? byLetter(state.letter) : null;
  const canRun = !state.running && (state.letter || !isFixtures(state.cfg));
  const sr = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  return `${stepHead(0, "Intake &amp; triage", "Type the tenant's account, dictate it as it is told, or add the notice, lease or petition. The agent extracts the facts, drops the raw input, and asks one question if something is missing.")}
  <div class="grid g2">
    <div class="card">
      <h2>Intake</h2>
      <div style="display:flex;gap:16px;align-items:center;margin-bottom:10px">
        <button class="mic ${state.recognizer ? "on" : ""}" data-act="mic" ${sr ? "" : "disabled"} aria-label="${state.recognizer ? "Stop dictation" : "Start dictation"}">🎙</button>
        <div style="flex:1">
          <div class="muted" style="font-size:13px">${sr ? (state.recognizer ? "Listening… speak in the tenant's own words." : "Tap to dictate. Audio is transcribed by the browser and not stored.") : "Dictation is not available in this browser. Type instead."}</div>
          <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
            ${s ? `<button class="btn small" data-act="demo">▶ Play demo intake</button>` : ""}
            <button class="btn small" data-act="clear">Clear</button>
            <select id="dictLang" aria-label="Dictation language" style="width:auto;padding:5px 10px;font-size:13px">
              ${[["en-US", "Dictate: English"], ["es-US", "Dictate: Español"], ["zh-CN", "Dictate: 中文"], ["bn-IN", "Dictate: বাংলা"], ["ht-HT", "Dictate: Kreyòl"]].map(([v, l]) => `<option value="${v}" ${state.dictLang === v ? "selected" : ""}>${l}</option>`).join("")}
            </select>
          </div>
        </div>
      </div>
      <label class="fld" for="transcript">Tenant's account (typed or transcribed)</label>
      <textarea id="transcript" placeholder="What is happening at home, which block, when is the hearing, household income…">${esc(state.transcript)}</textarea>
      <label class="fld" for="upload">Notice, lease, petition or rent demand (photo or PDF)</label>
      <input id="upload" type="file" accept="image/*,application/pdf" multiple>
      <div class="files">${state.files.map((f, i) => `<div class="file">📄 Document ${i + 1} · ${esc(f.type || "file")} · ${Math.ceil(f.size / 1024)} KB<button class="btn small" data-rm="${i}">Remove</button></div>`).join("")}</div>
      <p class="muted" style="font-size:12px;margin-top:8px">Files stay in this tab's memory, go to the agent once, and are dropped. File names are never sent.</p>
      <div style="display:flex;gap:10px;align-items:center;margin-top:12px">
        <button class="btn primary" data-act="run" ${canRun ? "" : "disabled"}>${state.running ? "Agent working…" : "Run the agent"}</button>
        <span class="muted" style="font-size:13px">${esc(state.status)}</span>
      </div>
      ${!state.letter && isFixtures(state.cfg) ? '<p class="muted" style="margin-top:8px">Fixture mode: pick a scenario with Switch case first.</p>' : ""}
      ${state.error ? `<div class="error" style="margin-top:10px">${esc(state.error)}</div>` : ""}
    </div>
    <div class="grid" style="align-content:start">
      <div class="card"><h2>Triage</h2>
        ${state.agentText ? `<div class="agentmsg" style="margin-bottom:12px"><div class="who">Agent</div>${esc(state.agentText)}</div>` : ""}
        ${state.brief?.intake ? `
        <p class="muted" style="font-size:13px">${esc(t.sourceLabel)}</p>
        <div class="solid" style="padding:12px;border-radius:12px;margin-bottom:12px">${esc(t.summary)}</div>
        <dl class="kv">
          <dt>Block</dt><dd>${esc(t.block)}</dd>
          <dt>Tract</dt><dd class="mono">${esc(t.tract)}</dd>
          <dt>Hearing</dt><dd>${esc(fmtWhen(state.brief.intake.hearing_at))}</dd>
          <dt>Notice</dt><dd>${esc(t.notice.type)} · served ${esc(t.notice.servedOn)} · ${esc(t.notice.daysGiven)} days given</dd>
          <dt>Rent owed</dt><dd>${typeof state.brief.intake.notice?.rent_owed_usd === "number" ? usd(state.brief.intake.notice.rent_owed_usd) : esc(t.notice.rentOwedUsd)}</dd>
          <dt>Hazards</dt><dd class="chips">${t.hazards.length ? t.hazards.map((h) => `<span class="pill hazard">! ${esc(h)}</span>`).join("") : '<span class="muted">None reported</span>'}</dd>
          <dt>Household</dt><dd>${esc(t.household.children)} children · income ${esc({ le_200_fpl: "≤200% FPL", gt_200_fpl: ">200% FPL", unknown: "unknown" }[t.household.incomeBand] || t.household.incomeBand)} · ${t.household.residential === false ? "<b>not residential</b>" : t.household.residential ? "residential" : "tenancy unknown"}</dd>
          <dt>Urgency</dt><dd>${t.urgency.reasons.map(esc).join(" · ") || MISSING}</dd>
        </dl>` : `<p class="muted">The triage fills in when the agent returns.</p>`}
      </div>
      ${t.screening.length ? `<div class="card"><h2>Screening</h2><table><thead><tr><th>Rule</th><th>Result</th><th>Effect</th></tr></thead><tbody>
        ${t.screening.map((s) => `<tr><td>${esc(s.rule)}</td><td>${resultPill(s.result)}</td><td>${esc(s.effect)}</td></tr>`).join("")}</tbody></table>
        <p class="muted" style="font-size:12px;margin-top:8px">Decided in code from the bulletin rows, not by the model. The agent never refuses a family; limits go to the attorney.</p></div>` : ""}
    </div>
  </div>`;
}

function resultPill(r) {
  return `<span class="pill ${r === "pass" ? "" : r === "fail" ? "grey" : "amber"}">${esc(r)}</span>`;
}

function pageCorroboration(p) {
  const c = p.corroboration;
  const s = c.strength;
  return `${stepHead(1, "311 corroboration", "Open residential 311 records on the block, checked against the tenant's account. Records that rank high but are not eligible are thrown back, each with its reason.")}
  <div class="grid g4" style="margin-bottom:16px">
    ${stat("Records reviewed", c.kept.length + c.thrown.length, "top matches by similarity")}
    ${stat("Kept as evidence", c.kept.length, "eligible, with request_id")}
    ${stat("Thrown back", c.thrown.length, "each with exclusion_reason")}
    ${stat("Evidence strength", esc(s.level), "decided by rule, below")}
  </div>
  <div class="grid g2">
    <div class="grid" style="align-content:start">
      <div class="card"><h2>Kept</h2>
        ${c.kept.length ? `<table><thead><tr><th>request_id</th><th>Block</th><th>Type / status</th><th>Similarity</th></tr></thead><tbody>
          ${c.kept.map((k) => `<tr><td class="mono">${esc(k.requestId)}</td><td>${esc(k.blockAddress)}${k.sameBlock ? ' <span class="pill">same block</span>' : ""}</td>
            <td>${esc(k.complaintType)}<br><span class="muted">${esc(k.inspectionStatus)}</span>${k.whyRelevant ? `<br><span style="font-size:13px">${esc(k.whyRelevant)}</span>` : ""}</td>
            <td>${typeof k.similarity === "number" ? k.similarity.toFixed(2) : MISSING}${k.weak ? '<br><span class="pill amber">weak</span>' : ""}</td></tr>`).join("")}</tbody></table>`
          : `<div class="empty">${esc(c.emptyMessage)}</div>`}
        <p class="note boundary" style="margin-top:12px">${esc(c.scopeNote)}</p>
      </div>
      <div class="card"><h2>Thrown back</h2>
        ${c.thrown.length ? `<table><thead><tr><th>request_id</th><th>exclusion_reason</th><th>Similarity</th></tr></thead><tbody>
          ${c.thrown.map((x) => `<tr><td class="mono">${esc(x.requestId)}</td><td>${esc(x.reason)}</td><td>${typeof x.similarity === "number" ? x.similarity.toFixed(2) : MISSING}</td></tr>`).join("")}</tbody></table>`
          : '<p class="muted">Nothing was thrown back.</p>'}
      </div>
    </div>
    <div class="grid" style="align-content:start">
      <div class="card"><h2>Evidence strength: ${esc(s.level)}</h2>
        <p class="solid" style="padding:10px 12px;border-radius:12px">${esc(s.rule || MISSING)}</p>
        <dl class="kv" style="margin-top:10px">
          <dt>Same block</dt><dd>${esc(s.inputs.eligible_same_block ?? MISSING)}</dd>
          <dt>Same tract</dt><dd>${esc(s.inputs.eligible_same_tract ?? MISSING)}</dd>
          <dt>Best distance</dt><dd>${typeof s.inputs.best_distance === "number" ? s.inputs.best_distance.toFixed(2) : MISSING}</dd>
        </dl>
        <ul class="plain muted" style="margin-top:10px;font-size:13px">
          <li><b>strong</b>: ≥1 eligible record on the same block, cosine distance ≤ 0.85</li>
          <li><b>moderate</b>: same tract only, or best distance 0.85–0.90</li>
          <li><b>none</b>: nothing eligible, or best distance &gt; 0.90 → fallback</li></ul>
        ${s.level === "none" ? '<p class="note warn" style="margin-top:10px">No evidence is a reason to look harder, not proof that no hazard exists.</p>' : ""}
      </div>
      <div class="card"><h2>Why records get thrown back</h2>
        <p style="font-size:14px">Eligibility comes from the data: a residential property, an open status, and no closed date. Planted records written like tenant speech often rank first; the filter removes them, and the reason shown is the one the data gives.</p></div>
    </div>
  </div>`;
}

const STATUS_TEXT = { eligible: "Eligible", ineligible: "Not eligible", pending_documents: "Needs a document", pending_income: "Needs income check" };
const STATUS_PILL = { eligible: "", ineligible: "grey", pending_documents: "amber", pending_income: "amber" };

function pageMatches(p) {
  const m = p.matches;
  const f = state.filter;
  const showS = f === "all" || f === "statutes";
  const showF = f === "all" || f === "funds";
  return `${stepHead(2, "Statute &amp; relief match", "Our 3 statutes and 4 relief funds, matched to this case. Fund status is decided in code from the bulletin rows; the model only explains it.")}
  <div class="card" style="display:flex;align-items:center;gap:12px;margin-bottom:16px;padding:10px 14px">
    <div class="tabs" role="tablist">${[["all", "All"], ["statutes", "Statutes"], ["funds", "Relief funds"]].map(([k, l]) =>
      `<button role="tab" aria-selected="${f === k}" class="${f === k ? "on" : ""}" data-filter="${k}">${l}</button>`).join("")}</div>
    <span class="muted" style="margin-left:auto;font-size:13px">${m.statutes.length} statutes · ${m.funds.filter((x) => x.status === "eligible").length} of 4 funds eligible</span>
  </div>
  ${m.procedureFlags.length ? `<div class="note warn" style="margin-bottom:16px"><b>Possible procedure defense, for the attorney:</b> ${m.procedureFlags.map(esc).join("; ")}</div>` : ""}
  ${showS ? `<h2>Statutes</h2><div class="grid g2e" style="margin-bottom:20px">${m.statutes.length ? m.statutes.map((s) => `
    <div class="card match solid"><div class="head"><span class="pill blue mono">${esc(s.id)}</span><span class="muted mono" style="font-size:13px">${esc(s.citation)}</span></div>
      <h3>${esc(s.title)}</h3><p style="font-size:14px">${esc(s.protection)}</p>
      ${s.appliesBecause ? `<p style="font-size:14px"><b>Applies because:</b> ${esc(s.appliesBecause)}</p>` : ""}</div>`).join("")
      : '<div class="empty">No statute matched from the facts so far.</div>'}</div>` : ""}
  ${showF ? `<h2>Relief funds, ranked</h2><div class="grid g2e">${m.funds.length ? m.funds.map((x, i) => `
    <div class="card match solid"><div class="head"><span class="pill blue mono">${esc(x.id)}</span><span class="pill ${STATUS_PILL[x.status] ?? "grey"}">${esc(STATUS_TEXT[x.status] || x.status)}</span><span class="rank">#${i + 1}</span></div>
      <h3>${esc(x.program)}</h3><div class="muted" style="font-size:13px">${esc(x.agency)}</div>
      <ul class="crit"><li class="${esc(x.criteria)}">${esc(x.why || MISSING)}</li></ul>
      <dl class="kv" style="margin-top:8px"><dt>Up to</dt><dd>${usd(x.maxUsd)}</dd><dt>Intake</dt><dd>${x.intakeUrl ? `<a href="${esc(x.intakeUrl)}" target="_blank" rel="noopener noreferrer">${esc(x.intakeUrl)}</a>` : MISSING}</dd></dl></div>`).join("")
      : '<div class="empty">Funds appear when the agent returns.</div>'}</div>` : ""}`;
}

function pageTract(p) {
  const t = p.tract;
  return `${stepHead(3, "Tract context", "The census tract around the block: rent burden, modeled eviction filings and open 311 cases. This describes the neighbourhood, not this family's case.")}
  <div class="grid g2">
    <div class="card"><h2>Tract <span class="mono">${esc(t.geoid)}</span></h2>
      ${mapSvg({ here: t.geoid !== MISSING ? t.geoid : null })}${mapLegend()}</div>
    <div class="grid" style="align-content:start">
      <div class="card solid"><table><tbody>${t.rows.map((r) => `<tr><td>${esc(r.label)}</td><td style="text-align:right;font-weight:600">${esc(r.value)}</td></tr>`).join("")}</tbody></table>
        ${t.silentDistress ? `<p class="note" style="margin-top:12px"><b>Silent distress.</b> ${esc(t.silentDistressNote)}</p>` : ""}</div>
      ${state.brief?.equity_note ? `<div class="card"><h3>Equity note</h3><p>${esc(state.brief.equity_note)}</p><a href="#/equity">See the Equity Audit →</a></div>` : ""}
      <div class="card"><h3>Provenance</h3><p class="muted" style="font-size:13px">${esc(t.provenance)}</p></div>
    </div>
  </div>`;
}

function pageGrounding(p) {
  const g = p.grounding;
  const c = p.corroboration;
  const checks = [
    ["Every cited ID appears in the brief", g.ok],
    ["Evidence holds only eligible records, each with a request_id", c.kept.every((k) => k.requestId && !k.requestId.startsWith("DECOY-"))],
    ["Every thrown-back record names its exclusion_reason", c.thrown.every((x) => x.reason && x.reason !== MISSING)],
    ["Every statute carries its statute_section_id", p.matches.statutes.every((s) => s.id)],
    ["Every fund carries its bulletin_id", p.matches.funds.every((f) => f.id)],
    ["The brief says what it cannot prove", !!p.brief.evidenceBoundary],
  ];
  const trace = state.brief?.trace || [];
  return `${stepHead(4, "Grounding check", "Every ID in the memo and the drafted 311 complaint is checked against the brief. Anything the model wrote that the data did not return is caught here.")}
  <div class="grid g2">
    <div class="grid" style="align-content:start">
      <div class="card"><h2>Cited IDs ${g.cited.length ? (g.ok ? '<span class="pill">all grounded</span>' : '<span class="pill amber">ungrounded IDs found</span>') : ""}</h2>
        ${g.cited.length ? `<table><thead><tr><th>ID</th><th>Found as</th><th>Grounded</th></tr></thead><tbody>
          ${g.cited.map((x) => `<tr><td class="mono">${esc(x.id)}</td><td>${esc(x.kind || "not in the brief")}</td><td>${x.grounded ? "✓" : '<span class="pill amber">no</span>'}</td></tr>`).join("")}</tbody></table>`
          : '<p class="muted">No memo yet.</p>'}
        ${g.traceNotes.length ? `<h3 style="margin-top:14px">From the agent's post-check</h3><ul class="plain">${g.traceNotes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
      </div>
      <div class="card"><h2>Invariants</h2><ul class="crit">${checks.map(([l, ok]) => `<li class="${ok ? "met" : "needs_document"}">${esc(l)}</li>`).join("")}</ul></div>
    </div>
    <div class="card"><h2>Agent trace</h2>
      ${trace.length ? `<table><thead><tr><th>Step</th><th>Status</th><th>Why</th><th style="text-align:right">ms</th></tr></thead><tbody>
        ${trace.map((t) => `<tr><td class="mono">${esc(t.step)}</td><td>${esc(t.status)}</td><td>${esc(t.why)}</td><td style="text-align:right">${esc(t.ms)}</td></tr>`).join("")}</tbody></table>`
        : '<p class="muted">The trace fills in as the agent works.</p>'}
    </div>
  </div>`;
}

function md(src) {
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`(.+?)`/g, "<code>$1</code>").replace(/(^|[^*])\*(?!\s)(.+?)\*/g, "$1<i>$2</i>");
  const out = [];
  let list = null;
  for (const line of String(src || "").split("\n")) {
    const li = line.match(/^\s*[-*]\s+(.*)/);
    if (li) { (list ||= []).push(`<li>${inline(li[1])}</li>`); continue; }
    if (list) { out.push(`<ul>${list.join("")}</ul>`); list = null; }
    const h = line.match(/^(#{1,3})\s+(.*)/);
    if (h) out.push(`<h${h[1].length + 1}>${inline(h[2])}</h${h[1].length + 1}>`);
    else if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  if (list) out.push(`<ul>${list.join("")}</ul>`);
  return out.join("");
}

function pageBrief(p) {
  const b = p.brief;
  const band = p.caseInfo.clockBand;
  const cols = [["days_0_3", "0–3 days"], ["days_4_14", "4–14 days"], ["days_15_plus", "15+ days"]];
  return `${stepHead(5, "Tenant Stabilization Brief", "For the attorney tonight. Every ID in it came back from a tool or the intake. It is a draft: the attorney decides.", false)}
  <div style="display:flex;gap:10px;margin-bottom:16px" class="noprint">
    <button class="btn" data-act="copy" ${b.memoMarkdown ? "" : "disabled"}>Copy memo (markdown)</button>
    <button class="btn" data-act="print">Print / save as PDF</button>
  </div>
  <div class="grid g2">
    <div class="grid" style="align-content:start">
      <div class="memo"><span class="draft">${esc(b.draftLabel)}</span>${b.memoMarkdown ? md(b.memoMarkdown.replace(/^\s*\**DRAFT for paralegal review\**\s*\n?/i, "")) : '<p class="muted">The memo appears when the agent finishes.</p>'}</div>
      <div class="card"><h2>Next steps by hearing clock</h2><div class="clock">${cols.map(([k, l]) => `
        <div class="col ${band === k ? "now" : ""}"><b>${l}</b>${band === k ? ' <span class="pill red">now</span>' : ""}
          ${b.nextSteps[k].length ? `<ul>${b.nextSteps[k].map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : '<p class="muted" style="font-size:13px;margin-top:6px">—</p>'}</div>`).join("")}</div></div>
    </div>
    <div class="grid" style="align-content:start">
      <div class="card solid"><h2>Options for the attorney</h2>
        ${b.attorneyOptions.length ? `<ul class="plain">${b.attorneyOptions.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : '<p class="muted">None listed.</p>'}
        <p class="muted" style="font-size:12px;margin-top:8px">Options to weigh, not advice.</p></div>
      ${b.fallback.needed ? `<div class="card solid"><h2>Fallback: no corroborating record</h2>
        ${b.fallback.draft311 ? `<h3>Drafted 311 / HPD complaint</h3><pre class="draft311">${esc(b.fallback.draft311)}</pre>` : '<p class="muted">No draft yet.</p>'}
        ${b.fallback.photoChecklist.length ? `<h3 style="margin-top:12px">Photo checklist</h3><ul class="plain">${b.fallback.photoChecklist.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
        <p class="muted" style="font-size:12px;margin-top:8px">Nothing is filed or sent. The paralegal reviews and files.</p></div>` : ""}
      ${b.equityNote ? `<div class="card"><h3>Equity note</h3><p>${esc(b.equityNote)}</p></div>` : ""}
      <div class="note boundary"><b>What this cannot prove.</b> ${esc(b.evidenceBoundary)}</div>
    </div>
  </div>`;
}

function pageEquity() {
  const max = Math.max(...EQUITY_ROWS.map((r) => r.severeBurden));
  return `<div class="pagehead"><div><div class="eyebrow">Reference</div><h1>Equity Audit</h1>
    <p class="lede">If help were gated on an open 311 complaint, who would it miss? Four groups of NYC tracts, precomputed once by the data lane. These numbers describe the metro; they are not about any one family and never feed the agent's ranking.</p></div></div>
  <div class="grid g4" style="margin-bottom:16px">
    ${stat("Overlap", "3 of 20", "311-gated vs need-ranked top 20")}
    ${stat("Severe burden", "28.3% → 41.5%", "311-gated top 20 vs need-ranked top 20")}
    ${stat("Silent-distress tracts", "45", "0 open residential 311s")}
    ${stat("Renter units in them", "100,170", "22.9% of the metro")}
  </div>
  <div class="card solid"><table><thead><tr><th>Group</th><th>Tracts</th><th>Renter units</th><th>Severe rent burden</th><th>Open res. 311</th><th>Filings / yr (modeled)</th><th>In need top 20</th><th>Asian share</th><th>Hispanic share</th></tr></thead><tbody>
    ${EQUITY_ROWS.map((r) => `<tr><td><b>${esc(r.cohort)}</b><br><span class="muted" style="font-size:12px">${esc(r.definition)}</span></td>
      <td>${num(r.tracts)}</td><td>${num(r.renterUnits)}<br><span class="muted" style="font-size:12px">${pct(r.shareOfMetro)} of metro</span></td>
      <td style="min-width:130px">${pct(r.severeBurden)}<div class="bar"><span style="width:${(r.severeBurden / max) * 100}%"></span></div></td>
      <td>${num(r.open311)}</td><td>${num(r.filingsModeled)}</td><td>${r.overlapNeedTop20 === null ? "—" : `${r.overlapNeedTop20} of 20`}</td>
      <td>${pct(r.asianShare)}</td><td>${pct(r.hispanicShare)}</td></tr>`).join("")}</tbody></table></div>
  <div class="grid g2e" style="margin-top:16px">
    <div class="card"><h2>What it shows</h2><ul class="plain">
      <li>A rule that needs an open 311 picks tracts with lower severe rent burden (28.3%) than a need-ranked list (41.5%). The two lists share only 3 of 20 tracts.</li>
      <li>45 tracts, about 100k renter units, have high need and no open residential 311 at all. Silence is not safety.</li>
      <li>Silent tracts have a higher Asian share (15.8% vs 5.2% in the 311-gated list). This is consistent with language-access under-reporting; it does not show the cause.</li></ul></div>
    <div class="card"><h2>How the agent uses it</h2>
      <p style="font-size:14px">The agent never ranks on demographics. A tract in the silent-distress group gets one equity line in the brief and a drafted 311 complaint, so a missing record becomes a reason to look harder.</p>
      <p class="muted" style="font-size:13px">${esc(EQUITY_PROVENANCE)}</p></div>
  </div>`;
}

function pageConnection() {
  const fx = isFixtures(state.cfg);
  const origin = location.origin;
  return `<div class="pagehead"><div><div class="eyebrow">System</div><h1>Agent connection</h1>
    <p class="lede">Run on the offline fixtures, or point the app at an ADK <code>api_server</code>. Settings live in the page URL (<code>?agent=</code>, <code>?app=</code>, <code>?user=</code>), then <code>config.js</code>.</p></div></div>
  <div class="grid g2">
    <div class="card solid">
      <div class="tabs" style="margin-bottom:12px"><button class="${fx ? "on" : ""}" data-mode="fixtures">Fixtures</button><button class="${fx ? "" : "on"}" data-mode="adk">ADK backend</button></div>
      <label class="fld" for="cfgUrl">Base URL</label><input id="cfgUrl" type="url" value="${esc(fx ? "fixtures" : state.cfg.agentUrl)}" ${fx ? "disabled" : ""}>
      <label class="fld" for="cfgApp">App name (agent folder). Empty: first app from <code>/list-apps</code></label><input id="cfgApp" type="text" value="${esc(state.cfg.appName)}" ${fx ? "disabled" : ""}>
      <label class="fld" for="cfgUser">User ID</label><input id="cfgUser" type="text" value="${esc(state.cfg.userId)}" ${fx ? "disabled" : ""}>
      <div style="display:flex;gap:10px;margin-top:14px"><button class="btn primary" data-act="savecfg">Apply</button><button class="btn" data-act="testcfg" ${fx ? "disabled" : ""}>Test connection</button></div>
      <div id="cfgResult" style="margin-top:10px">${state.apps ? `<div class="note">Reachable. Apps: ${state.apps.map((a) => `<code>${esc(a)}</code>`).join(", ") || "none"}</div>` : ""}</div>
      <hr style="border:0;border-top:1px solid var(--line);margin:18px 0">
      <button class="btn" data-act="reset">Reset current case</button> <span class="muted" style="font-size:13px">Clears the intake, files and brief from this tab.</span>
    </div>
    <div class="card"><h2>Backend contract</h2>
      <p style="font-size:14px">Start the agent from the folder above the agent package:</p>
      <pre class="draft311">adk api_server --port 8000 --allow_origins=${esc(origin)}</pre>
      <p style="font-size:14px;margin-top:10px">The app creates a session, posts the intake to <code>/run_sse</code>, and reads <b>one</b> session-state key: <code>brief</code>, holding the Brief JSON (<code>agent/brief.py</code>). The adapter maps it onto every page. Any other key is ignored.</p>
      <p style="font-size:14px">Fixtures mode loads <code>fixtures/&lt;A–F&gt;.json</code> (the agent lane's), falling back to <code>fixtures/brief-&lt;A–F&gt;.json</code>.</p>
    </div>
  </div>`;
}

// ---------------------------------------------------------------- map
const SEQ = ["#e3ece8", "#c2d6cd", "#93b7a8", "#5f8f7e", "#2f5d50"];
function mapLegend() {
  return `<div class="legend">Severe rent burden: ${SEQ.map((c, i) => `<span><i style="background:${c}"></i>${["<15%", "15–25%", "25–35%", "35–45%", "≥45%"][i]}</span>`).join("")}
    <span><i style="background:#fff;outline:2px solid var(--accent)"></i>silent distress</span></div>
    <p class="muted" style="font-size:12px;margin-top:4px">Tract shapes from the ACS table. No basemap.</p>`;
}
function binColor(v) { return typeof v !== "number" ? "#eee" : SEQ[v < 0.15 ? 0 : v < 0.25 ? 1 : v < 0.35 ? 2 : v < 0.45 ? 3 : 4]; }

const CAT311 = ["Heat / hot water", "Leaks / plumbing", "Electrical", "Unsanitary", "Other"];
function mapSvg({ here = null, marks = [] } = {}) {
  const fc = state.tracts;
  if (!fc) return '<div class="empty">Loading tract shapes…</div>';
  if (!fc.features?.length) return '<div class="empty">Tract shapes not found.</div>';
  const rings = (g) => (g.type === "Polygon" ? g.coordinates : g.type === "MultiPolygon" ? g.coordinates.flat() : []);
  let [x0, y0, x1, y1] = [180, 90, -180, -90];
  for (const f of fc.features) for (const r of rings(f.geometry)) for (const [x, y] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const k = Math.cos(((y0 + y1) / 2) * Math.PI / 180);
  const W = 600, pad = 10;
  const s = (W - 2 * pad) / ((x1 - x0) * k);
  const H = Math.round((y1 - y0) * s + 2 * pad);
  const P = ([x, y]) => `${((x - x0) * k * s + pad).toFixed(1)},${((y1 - y) * s + pad).toFixed(1)}`;
  const centroid = {};
  const paths = fc.features.map((f) => {
    const pr = f.properties || {};
    const rs = rings(f.geometry);
    const pts = rs[0] || [];
    centroid[pr.census_tract_geoid] = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
    const d = rs.map((r) => `M${r.map(P).join("L")}Z`).join("");
    const cls = [pr.silent_distress_flag ? "silent" : "", pr.census_tract_geoid === here ? "here" : ""].join(" ");
    return `<path d="${d}" fill="${binColor(pr.severe_rent_burden_rate)}" class="${cls}"><title>${esc(pr.census_tract_geoid)} · severe burden ${pct(pr.severe_rent_burden_rate)} · open 311: ${esc(pr.open_residential_311_count)}${pr.silent_distress_flag ? " · silent distress" : ""}</title></path>`;
  });
  const hereC = here && centroid[here];
  const markSvg = marks.map((m, i) => {
    const c = centroid[m.geoid];
    if (!c) return "";
    const [cx, cy] = P(c).split(",").map(Number);
    const dx = (marks.filter((o, j) => j < i && o.geoid === m.geoid).length) * 22;
    return `<g class="mk" data-case="${m.letter}" style="cursor:pointer"><circle cx="${cx + dx}" cy="${cy}" r="10" fill="var(--ink)"/><text x="${cx + dx}" y="${cy + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">${m.letter}</text></g>`;
  }).join("");
  const hereSvg = hereC ? (() => { const [cx, cy] = P(hereC).split(",").map(Number); return `<circle cx="${cx}" cy="${cy}" r="14" fill="none" stroke="var(--ink)" stroke-width="2"/>`; })() : "";
  // Context layer only: ZIP-level HPD 311 request counts (all statuses). Never evidence; no request_id.
  const hist = state.show311 && state.hist311;
  const histSvg = !hist ? "" : (hist.zips || []).filter((z) => z.zip !== "12345" && z.lon >= x0 && z.lon <= x1 && z.lat >= y0 && z.lat <= y1).map((z) => {
    const row = z.counts?.[String(state.y311 || 2025)] || [];
    const ci = state.c311 ?? -1;
    const n = ci < 0 ? row.reduce((a, b) => a + b, 0) : row[ci] || 0;
    const heat = row[0] || 0;
    if (!n) return "";
    const [cx, cy] = P([z.lon, z.lat]).split(",").map(Number);
    return `<circle cx="${cx}" cy="${cy}" r="${(Math.sqrt(n) / (ci < 0 ? 9 : 5)).toFixed(1)}" fill="#b5532a" fill-opacity="0.38" stroke="#b5532a" stroke-width="0.6" pointer-events="visiblePainted"><title>ZIP ${esc(z.zip)} · ${state.y311 || 2025} HPD 311 requests${ci < 0 ? "" : " (" + CAT311[ci] + ")"}: ${n} (heat ${heat}) · neighborhood context, not evidence</title></circle>`;
  }).join("");
  const sel = (id, opts, cur) => `<select data-ctl="${id}" style="font-size:12px;margin-left:6px">${opts.map(([v, l]) => `<option value="${v}"${String(v) === String(cur) ? " selected" : ""}>${l}</option>`).join("")}</select>`;
  const ctrls = !hist ? "" : sel("c311", [[-1, "All housing"], ...CAT311.map((l, i) => [i, l])], state.c311 ?? -1) + sel("y311", (hist.years || []).map((y) => [y, y === hist.partialYear ? `${y} (partial)` : y]), state.y311 || 2025);
  const toggle = `<div style="margin-bottom:6px"><button class="btn ghost" data-act="h311" style="font-size:12px">${state.show311 ? "Hide" : "Show"} 311 history by ZIP</button>${ctrls}</div>`;
  const note = state.show311 ? `<p class="muted" style="font-size:12px;margin-top:4px">Circles: HPD 311 requests per ZIP in ${state.y311 || 2025}, all statuses (NYC Open Data erm2-nwe9). Neighborhood context only, not cited as evidence.</p>` : "";
  return `<div class="map">${toggle}<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Map of the 168 NYC tracts shaded by severe rent burden">${paths.join("")}${histSvg}${hereSvg}${markSvg}</svg>${note}</div>`;
}

// ---------------------------------------------------------------- render
function render() {
  const p = pages();
  renderShell(p);
  const r = route();
  const body = {
    caseload: () => pageCaseload(),
    triage: () => caseBar(p) + pageTriage(p),
    corroboration: () => caseBar(p) + pageCorroboration(p),
    matches: () => caseBar(p) + pageMatches(p),
    tract: () => caseBar(p) + pageTract(p),
    grounding: () => caseBar(p) + pageGrounding(p),
    brief: () => caseBar(p) + pageBrief(p),
    equity: () => pageEquity(),
    connection: () => pageConnection(),
  }[r] || (() => pageCaseload());
  $("#main").innerHTML = body();
  const lang = $("#dictLang");
  if (lang) lang.onchange = () => { state.dictLang = lang.value; };
}

// ---------------------------------------------------------------- actions
function resetCase(letter = null) {
  stopMic();
  Object.assign(state, { letter, brief: null, agentText: "", status: "", error: "", running: false, sessionId: null, transcript: "", files: [], menuOpen: false });
}

async function runFixture() {
  const { brief } = await loadFixture(state.letter);
  // Reveal sections in the order the agent produces them, so the sidebar
  // shows the same progress a live run does.
  const order = [["intake", "screening"], ["evidence", "excluded", "evidence_strength"], ["statutes", "funds"], ["tract"], ["equity_note", "fallback", "next_steps", "attorney_options", "evidence_boundary", "memo_markdown"]];
  const partial = { trace: [] };
  for (const keys of order) {
    for (const k of keys) partial[k] = brief[k];
    partial.trace = (brief.trace || []).slice(0, Math.ceil(((order.indexOf(keys) + 1) / order.length) * (brief.trace || []).length));
    state.brief = { ...partial };
    render();
    await sleep(350);
  }
  state.brief = brief;
}

async function run() {
  state.transcript = $("#transcript")?.value ?? state.transcript;
  state.running = true; state.error = ""; state.status = "Starting";
  stopMic();
  render();
  try {
    if (isFixtures(state.cfg)) {
      state.status = "Loading fixture";
      await runFixture();
    } else {
      if (!state.transcript.trim() && !state.files.length) throw new Error("Add the tenant's account or a document first.");
      const files = state.files;
      const res = await runAgent(state.cfg, {
        text: state.transcript, files, sessionId: state.sessionId,
        onBrief: (b) => { state.brief = b; render(); },
        onText: (t) => { state.agentText = t; render(); },
        onStatus: (s) => { state.status = s; render(); },
      });
      state.sessionId = res.sessionId;
      state.files = []; // dropped after sending
      if (!res.brief && !res.lastText) state.error = "The agent finished without a brief or a reply.";
    }
    state.status = state.brief ? "Brief ready" : "Waiting for your answer";
  } catch (e) {
    state.status = "";
    state.error = `${e.message}. ${isFixtures(state.cfg) ? "" : "Check the Agent connection page: is the api_server running, with --allow_origins set to this page's origin?"}`;
  } finally {
    state.running = false;
    render();
  }
}

function startMic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return;
  const rec = new SR();
  rec.lang = state.dictLang; rec.continuous = true; rec.interimResults = false;
  rec.onresult = (ev) => {
    const ta = $("#transcript");
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      if (ev.results[i].isFinal) state.transcript = `${(ta?.value ?? state.transcript).trim()} ${ev.results[i][0].transcript.trim()}`.trim();
    }
    if (ta) ta.value = state.transcript;
  };
  rec.onend = () => { if (state.recognizer === rec) { state.recognizer = null; render(); } };
  rec.onerror = (e) => { state.error = `Dictation stopped: ${e.error}`; };
  rec.start();
  state.recognizer = rec;
}
function stopMic() { const r = state.recognizer; state.recognizer = null; try { r?.stop(); } catch {} }

async function playDemo() {
  const s = byLetter(state.letter);
  if (!s) return;
  state.transcript = "";
  const ta = $("#transcript");
  for (const word of s.intake.split(" ")) {
    state.transcript += (state.transcript ? " " : "") + word;
    if (ta) ta.value = state.transcript;
    await sleep(45);
  }
}

function applyCfg(next) {
  state.cfg = next;
  const q = new URLSearchParams(location.search);
  q.set("agent", next.agentUrl);
  next.appName ? q.set("app", next.appName) : q.delete("app");
  q.set("user", next.userId);
  history.replaceState(null, "", `${location.pathname}?${q}${location.hash}`);
  state.apps = null;
  resetCase(state.letter);
}

document.addEventListener("click", async (ev) => {
  const t = ev.target.closest("[data-act],[data-case],[data-filter],[data-mode],[data-rm]");
  if (!t) { if (state.menuOpen && !ev.target.closest(".menu")) { state.menuOpen = false; render(); } return; }
  if (t.dataset.case) { resetCase(t.dataset.case); go("triage"); render(); return; }
  if (t.dataset.filter) { state.filter = t.dataset.filter; render(); return; }
  if (t.dataset.rm) { state.files.splice(Number(t.dataset.rm), 1); render(); return; }
  if (t.dataset.mode) {
    const url = t.dataset.mode === "fixtures" ? "fixtures" : (window.MN_CONFIG?.agentUrl && window.MN_CONFIG.agentUrl !== "fixtures" ? window.MN_CONFIG.agentUrl : "http://127.0.0.1:8000");
    applyCfg({ ...state.cfg, agentUrl: url }); render(); return;
  }
  switch (t.dataset.act) {
    case "h311":
      state.show311 = !state.show311;
      if (state.show311 && !state.hist311) state.hist311 = await fetch("data/nyc-311-history.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
      render(); break;
    case "menu": state.menuOpen = !state.menuOpen; render(); break;
    case "newcase": resetCase(null); go("triage"); render(); break;
    case "run": await run(); break;
    case "demo": await playDemo(); break;
    case "clear": state.transcript = ""; state.files = []; render(); break;
    case "mic": state.transcript = $("#transcript")?.value ?? state.transcript; state.recognizer ? stopMic() : startMic(); render(); break;
    case "copy": await navigator.clipboard.writeText(state.brief?.memo_markdown || ""); t.textContent = "Copied"; break;
    case "print": window.print(); break;
    case "reset": resetCase(null); render(); break;
    case "savecfg": {
      const url = $("#cfgUrl").disabled ? "fixtures" : $("#cfgUrl").value.trim() || "http://127.0.0.1:8000";
      applyCfg({ agentUrl: url.replace(/\/+$/, ""), appName: $("#cfgApp").value.trim(), userId: $("#cfgUser").value.trim() || "paralegal-01" });
      render(); break;
    }
    case "testcfg": {
      const out = $("#cfgResult");
      out.innerHTML = '<span class="muted">Testing…</span>';
      try { state.apps = await listApps(state.cfg); render(); }
      catch (e) { out.innerHTML = `<div class="error">Could not reach ${esc(state.cfg.agentUrl)}/list-apps: ${esc(e.message)}. Start the api_server with --allow_origins=${esc(location.origin)}.</div>`; }
      break;
    }
  }
});

document.addEventListener("keydown", (ev) => {
  const c = ev.target.closest?.("[data-case][role=button]");
  if (c && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); c.click(); }
});
document.addEventListener("input", (ev) => { if (ev.target.id === "transcript") state.transcript = ev.target.value; });
document.addEventListener("change", (ev) => {
  if (ev.target.dataset?.ctl) { state[ev.target.dataset.ctl] = Number(ev.target.value); render(); return; }
  if (ev.target.id === "upload") { state.files.push(...ev.target.files); ev.target.value = ""; render(); }
});

// ---------------------------------------------------------------- boot
render();
fetch("data/tracts.geojson").then((r) => (r.ok ? r.json() : { features: [] })).catch(() => ({ features: [] }))
  .then((fc) => { state.tracts = fc; render(); });
