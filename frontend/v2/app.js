// Monday Navigator v2: intake desk (cases) + live multi-turn conversation + brief + data audit.
// Talks to the ADK api_server through ../agent-client.js. Nothing is persisted in the browser.
import { createRecorder, speak } from "./voice.js";
import { resolveConfig, isFixtures, runAgent, listApps, unwrapBrief } from "../agent-client.js";

async function loadFixture(letter) {
  for (const p of [`../fixtures/scenario_${letter.toLowerCase()}.json`, `../fixtures/brief-${letter}.json`]) {
    const r = await fetch(p, { cache: "no-store" });
    if (!r.ok) continue;
    const brief = unwrapBrief(await r.json());
    if (brief) return { brief };
  }
  throw new Error("No fixture " + letter);
}

const DEPLOYED = "https://before-monday-agent-ftebm5hpdq-uc.a.run.app";
const qs = new URLSearchParams(location.search);
const cfg = resolveConfig(location.search, { ...(window.MN_CONFIG || {}), ...(qs.get("agent") ? {} : { agentUrl: DEPLOYED }) });
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const arr = (v) => (Array.isArray(v) ? v : []);
const money = (n) => (n == null ? "—" : "$" + Number(n).toLocaleString("en-US"));
const NF = "Not found in the data";
const pretty = (v) => String(v ?? "").replace(/_/g, " ");

// Minimal, escape-first markdown renderer for memo_markdown: headings, lists, bold, italic, code.
const mdInline = (t) => esc(t)
  .replace(/`([^`]+)`/g, "<code>$1</code>")
  .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
  .replace(/(^|[\s(])_([^_\n]+?)_(?=[\s.,;:)]|$)/g, "$1<em>$2</em>");
function md(src) {
  const out = []; let list = null, para = [];
  const flushP = () => { if (para.length) out.push(`<p>${para.map(mdInline).join("<br>")}</p>`); para = []; };
  const flushL = () => { if (list) out.push(`<${list.tag}>${list.items.map((i) => `<li>${mdInline(i)}</li>`).join("")}</${list.tag}>`); list = null; };
  for (const line of String(src ?? "").split("\n")) {
    let m;
    if (!line.trim()) { flushP(); flushL(); }
    else if ((m = line.match(/^(#{1,4})\s+(.*)$/))) { flushP(); flushL(); const n = Math.min(m[1].length + 2, 6); out.push(`<h${n}>${mdInline(m[2])}</h${n}>`); }
    else if ((m = line.match(/^\s*([-*]|\d+\.)\s+(.*)$/))) {
      flushP(); const tag = /\d/.test(m[1]) ? "ol" : "ul";
      if (!list || list.tag !== tag) { flushL(); list = { tag, items: [] }; }
      list.items.push(m[2]);
    } else { flushL(); para.push(line); }
  }
  flushP(); flushL();
  return out.join("");
}

/* ---------------- staff and cases ---------------- */
const STAFF = [
  { id: "mk", name: "Maya K.", color: "#b4532a" },
  { id: "jt", name: "Jordan T.", color: "#2f6b4f" },
  { id: "rs", name: "Rosa S.", color: "#3b5b9a" },
];
const staff = (id) => STAFF.find((s) => s.id === id);
const init = (n) => n.split(/\s+/).map((w) => w[0]).join("").slice(0, 2);
const avatar = (id) => { const s = staff(id); return `<span class="avs" style="background:${s.color}" title="${s.name}">${init(s.name)}</span>`; };
let me = "mk", scope = "mine", sfilter = "any", current = null, token = 0;
let cases = [];

const SEEDS = [
  { l: "A", owner: "mk", title: "Mold and a leak, child coughing", updated: "1h ago" },
  { l: "C", owner: "jt", title: "No hot water, boiler room locked", updated: "25m ago" },
  { l: "B", owner: "jt", title: "No heat, never called 311", updated: "2h ago" },
  { l: "F", owner: "rs", title: "Rent arrears only", updated: "yesterday", sent: true },
  { l: "D", owner: "mk", title: "Boiler shutdown, block not given", updated: "3h ago" },
];

function status(c) {
  if (c.sent) return { cls: "sent", label: "With attorney" };
  if (c.running) return { cls: "new", label: "Agent working" };
  const b = c.brief;
  if (!c.intake) return { cls: "new", label: "Draft" };
  if (!b || !b.memo_markdown) return { cls: "need", label: c.lastAsk ? "Agent asked" : "In progress" };
  const f = arr(b.funds);
  if (f.some((x) => x.status === "pending_income")) return { cls: "soft", label: "Needs income" };
  if (f.some((x) => x.status === "pending_documents")) return { cls: "soft", label: "Needs papers" };
  return { cls: "ready", label: "Brief ready" };
}
const hoursOf = (c) => c.brief?.intake?.hearing_in_hours ?? c.hearingH ?? null;
const clock = (h) => h == null ? `<span class="hclock">No date<small>not given</small></span>` : `<span class="hclock ${h <= 72 ? "urgent" : ""}">${Math.floor(h / 24)}d ${Math.round(h % 24)}h<small>${h <= 72 ? "72h or less" : "until hearing"}</small></span>`;
const blockOf = (c) => c.brief?.intake?.block_address?.replace(/, New York, NY$/, "") || c.block || "—";

/* ---------------- dashboard ---------------- */
function renderHome() {
  $("#hello").textContent = `Good afternoon, ${staff(me).name.split(" ")[0]}`;
  $("#today").textContent = new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  const pool = cases.filter((c) => scope === "all" || c.owner === me);
  const n = (f) => pool.filter(f).length;
  $("#kpis").innerHTML = `
    <div class="kpi" data-f="any"><div class="k">Open cases</div><div class="v">${n((c) => !c.sent)}</div><div class="s">${scope === "all" ? "whole desk" : "assigned to you"}</div></div>
    <div class="kpi red" data-f="any"><div class="k">Hearing in 72h or less</div><div class="v">${n((c) => hoursOf(c) != null && hoursOf(c) <= 72 && !c.sent)}</div><div class="s">court-case funds ranked first</div></div>
    <div class="kpi amb" data-f="waiting"><div class="k">Waiting on information</div><div class="v">${n((c) => ["need", "soft"].includes(status(c).cls))}</div><div class="s">the agent asked a question</div></div>
    <div class="kpi grn" data-f="ready"><div class="k">Briefs ready for review</div><div class="v">${n((c) => status(c).cls === "ready")}</div><div class="s">hand to an attorney tonight</div></div>`;
  $("#kpis").querySelectorAll("[data-f]").forEach((k) => (k.onclick = () => { sfilter = k.dataset.f; syncSeg(); renderHome(); }));
  const rows = pool
    .filter((c) => sfilter === "any" || (sfilter === "waiting" && ["need", "soft"].includes(status(c).cls)) || status(c).cls === sfilter)
    .sort((a, b) => (hoursOf(a) ?? 9e9) - (hoursOf(b) ?? 9e9));
  $("#rows").innerHTML = rows.length ? rows.map((c) => {
    const s = status(c), b = c.brief, f = arr(b?.funds), el = f.filter((x) => x.status === "eligible").length;
    const ev = b?.evidence_strength?.level;
    return `<tr data-id="${c.id}"><td><div class="ct">${esc(c.title)}</div><div class="cs">${esc(c.sub || "")}</div></td><td>${esc(blockOf(c))}</td><td>${clock(hoursOf(c))}</td>
      <td><span class="st-chip ${s.cls}">${s.label}</span></td>
      <td class="mini-ev">${ev ? `<b style="color:${ev === "none" ? "var(--red)" : "var(--grn)"}">${ev[0].toUpperCase() + ev.slice(1)}</b> · ${arr(b.evidence).length} kept` : '<span class="muted">not searched</span>'}</td>
      <td>${f.length ? `<b>${el} / ${f.length}</b> eligible` : '<span class="muted">—</span>'}</td>
      <td>${avatar(c.owner)}</td><td class="cs">${c.updated}</td></tr>`;
  }).join("") : `<tr class="empty-row"><td colspan="8">Nothing here.</td></tr>`;
  $("#rows").querySelectorAll("tr[data-id]").forEach((r) => (r.onclick = () => openCase(r.dataset.id)));
}
const syncSeg = () => {
  document.querySelectorAll("#scope button").forEach((b) => b.classList.toggle("on", b.dataset.v === scope));
  document.querySelectorAll("#sfilter button").forEach((b) => b.classList.toggle("on", b.dataset.v === sfilter));
};
document.querySelectorAll("#scope button").forEach((b) => (b.onclick = () => { scope = b.dataset.v; syncSeg(); renderHome(); }));
document.querySelectorAll("#sfilter button").forEach((b) => (b.onclick = () => { sfilter = b.dataset.v; syncSeg(); renderHome(); }));
$("#meSel").innerHTML = STAFF.map((s) => `<option value="${s.id}">${s.name} · paralegal</option>`).join("");
$("#meSel").onchange = () => { me = $("#meSel").value; paintMe(); current ? renderSide() : renderHome(); };
const paintMe = () => { const s = staff(me); $("#meAv").textContent = init(s.name); $("#meAv").style.background = s.color; };

function show(view) {
  for (const v of ["home", "case", "brief", "data"]) $("#" + v).hidden = v !== view;
  document.querySelectorAll(".tabs a").forEach((a) => a.classList.toggle("on", a.dataset.v === (view === "data" ? "data" : "home")));
}
function showHome() { token++; current = null; show("home"); $("#crumb").innerHTML = ""; renderHome(); }
$("#toHome").onclick = showHome;
document.querySelectorAll(".tabs a").forEach((a) => (a.onclick = () => (a.dataset.v === "data" ? (token++, current = null, show("data"), $("#crumb").innerHTML = "") : showHome())));
$("#voiceBtn").onclick = () => {
  const c = { id: "v" + Date.now(), title: "Voice intake", sub: "voice conversation", owner: me, updated: "just now", intake: "", turns: [], brief: null, sessionId: null, voice: true };
  cases.unshift(c); openCase(c.id);
};
$("#newBtn").onclick = () => {
  const c = { id: "n" + Date.now(), title: "New intake", sub: "not started", owner: me, updated: "just now", intake: "", turns: [], brief: null, sessionId: null };
  cases.unshift(c); openCase(c.id);
};

/* ---------------- brief renderers (real Brief JSON) ---------------- */
const R = {};
const INCOME = { le_200_fpl: "≤200% FPL", gt_200_fpl: "above 200% FPL" };
R.slots = (b) => {
  const i = b?.intake || {};
  const hh = i.household || {};
  const s = [
    ["Hazards", arr(i.hazards).map(pretty).join(", ") || NF, arr(i.hazards).length ? "ok" : "soft"],
    ["Block", (i.block_address || "").replace(/, New York, NY$/, "") || "Not given", i.block_address ? "ok" : "need"],
    ["Borough", i.borough || NF, i.borough ? "ok" : "soft"],
    ["Hearing", i.hearing_in_hours != null ? `in ${Math.round(i.hearing_in_hours)}h` : "Not given", i.hearing_in_hours != null ? "ok" : "soft"],
    ["Notice", pretty(i.notice?.type) || NF, i.notice?.type ? "ok" : "soft"],
    ["Children", hh.children ?? NF, hh.children != null ? "ok" : "soft"],
    ["Income", INCOME[hh.income_band] || "Not given", INCOME[hh.income_band] ? "ok" : "soft"],
    ["Residential", hh.residential === false ? "No" : hh.residential ? "Yes" : NF, hh.residential === false ? "need" : "ok"],
  ];
  return `<div class="slots">${s.map(([k, v, st]) => `<div class="slot ${st}"><span class="slot-dot"></span><span class="slot-k">${k}</span><span class="slot-v">${esc(v)}</span></div>`).join("")}</div>`;
};
R.evidence = (b) => {
  const es = b.evidence_strength || {}, inp = es.inputs || {}, ev = arr(b.evidence), ex = arr(b.excluded);
  const decoys = ex.filter((x) => String(x.request_id).startsWith("DECOY-"));
  const lvl = es.level || "none";
  const total = ev.length + ex.length || 1;
  const row = (n, label, w, cls = "") => `<div class="fun-row ${cls}"><div class="fun-bar" style="width:${Math.max(8, w)}%"><b>${n}</b></div><span>${label}</span></div>`;
  return `<div class="two"><div><div class="strength"><div class="strength-head"><span class="badge ${lvl === "none" ? "pending_income" : "strong"}">${lvl[0].toUpperCase() + lvl.slice(1)}</span><span class="muted">evidence strength · rule-decided</span></div>
    <div class="strength-meter"><i style="width:${lvl === "strong" ? 100 : lvl === "moderate" ? 60 : 8}%"></i></div>
    <div class="strength-facts"><div><b>${inp.eligible_same_block ?? 0}</b><span>same block</span></div><div><b>${inp.eligible_same_tract ?? 0}</b><span>same tract</span></div><div><b>${inp.best_distance != null ? Number(inp.best_distance).toFixed(2) : "—"}</b><span>best distance</span></div></div></div></div>
    <div class="funnel">${row(total, "candidates from vector search", 100)}${row(ev.length, "kept: residential, open, on this block or tract", (100 * ev.length) / total, "hot")}
    <div class="fun-out">Thrown back: <b>${ex.length}</b>${decoys.length ? ` · including <b>${decoys.length}</b> planted decoy${decoys.length > 1 ? "s" : ""}` : ""}</div></div></div>
    ${ev.length ? `<div class="ev-list" style="margin-top:12px">${ev.slice(0, 5).map((e) => `<div class="ev"><div class="ev-main"><span class="mono id">${esc(e.request_id)}</span><span class="tag ${/CLASS C/.test(e.raw_complaint_type) ? "c" : /CLASS B/.test(e.raw_complaint_type) ? "b" : "a"}">${esc((e.raw_complaint_type || "").replace(" HABITABILITY VIOLATION", ""))}</span>${e.same_block ? '<span class="tag same">same block</span>' : '<span class="tag">same tract</span>'}${e.weak ? '<span class="tag x">weak</span>' : ""}<span class="lbl real" style="margin-left:auto">real · 311</span></div><div class="ev-sub"><span>${esc((e.block_address || "").replace(/, New York, NY$/, ""))} · ${esc(e.inspection_status)}</span><span class="mono dnum">sim ${Number(e.similarity).toFixed(2)}</span></div></div>`).join("")}</div>${ev.length > 5 ? `<p class="fine">+ ${ev.length - 5} more kept.</p>` : ""}`
      : `<p style="margin-top:12px"><b>No open residential 311 complaint matches this block.</b> That's a reason to look harder, not proof either way.</p>`}
    <p class="fine">Block-level records: conditions reported on the block, not verified in the tenant's unit.</p>`;
};
R.excluded = (b) => {
  const ex = arr(b.excluded), decoys = ex.filter((x) => String(x.request_id).startsWith("DECOY-")), other = ex.filter((x) => !String(x.request_id).startsWith("DECOY-"));
  const groups = {};
  for (const x of other) { const k = String(x.exclusion_reason).replace(/\(.*\)/, "").trim(); groups[k] = (groups[k] || 0) + 1; }
  return `${decoys.length ? `<div class="ex-list">${decoys.map((x) => `<div class="ex"><div class="ex-head"><span class="mono id">${esc(x.request_id)}</span><span class="lbl plant">planted decoy</span><span class="mono dnum">sim ${Number(x.similarity).toFixed(2)}</span></div><div class="ex-reason">${esc(x.exclusion_reason)}</div></div>`).join("")}</div>` : ""}
    ${Object.entries(groups).map(([k, n]) => `<div class="ex"><div class="ex-head"><b>${n}</b>&nbsp;records<span class="muted" style="margin-left:6px">${esc(k)}</span></div></div>`).join("")}
    <p class="fine">Filter: residential, closed_date IS NULL, status Open*. The DECOY prefix is not used to decide.</p>`;
};
R.law = (b) => `<div class="law-list">${arr(b.statutes).map((s) => `<div class="law"><div class="law-head"><span class="mono id">${esc(s.statute_section_id)}</span><span class="law-cite">${esc(s.code_citation)}</span></div><div class="law-title">${esc(s.ordinance_title)}</div><div class="law-text">${esc(s.protection)}</div>${s.applies_because ? `<div class="law-text" style="margin-top:4px"><i>Why it may apply:</i> ${esc(s.applies_because)}</div>` : ""}</div>`).join("") || `<p>${NF}</p>`}</div>`;
const FSTAT = { eligible: "Eligible", pending_income: "Needs income", pending_documents: "Needs papers", ineligible: "Not eligible" };
R.funds = (b) => `<div class="fund-list">${arr(b.funds).map((f) => `<div class="fund ${f.status}"><div class="fund-top"><span class="rank">${f.rank ?? ""}</span><span class="mono id">${esc(f.bulletin_id)}</span><span class="badge ${f.status}">${FSTAT[f.status] || f.status}</span></div><div class="fund-name">${esc(f.program_name)}</div><div class="fund-meta"><span class="amt">up to ${money(f.max_usd)}</span><span class="muted">${esc(f.administering_agency || "")}</span></div><div class="fund-why">${esc(f.why)}</div></div>`).join("")}</div><p class="fine">Status and order are decided by rules in code, not by the model.${hoursOf({ brief: b }) != null && hoursOf({ brief: b }) <= 72 ? " Hearing in 72h or less: funds that act on the court case are ranked first." : ""}</p>`;
R.tract = (b) => {
  const t = b.tract || {}, g = b.intake?.census_tract_geoid;
  if (!g) return `<p>${NF}</p>`;
  return `<div class="tract"><div class="tract-stats">
    <div><b>${t.severe_rent_burden_rate != null ? Math.round(t.severe_rent_burden_rate * 100) + "%" : "—"}</b><span>severe rent burden <span class="lbl real">real · ACS</span></span></div>
    <div><b>${t.rent_burden_pctile_in_metro != null ? Math.round(t.rent_burden_pctile_in_metro * 100) : "—"}<small>th</small></b><span>percentile in NYC</span></div>
    <div><b>${t.annual_filings_modeled ?? "—"}</b><span>filings / yr <span class="lbl mod">modeled</span></span></div>
    <div><b>${t.open_residential_311_count ?? "—"}</b><span>open residential 311 <span class="lbl real">real</span></span></div></div>
    ${t.rent_burden_pctile_in_metro != null ? `<div class="pbar"><i style="left:${t.rent_burden_pctile_in_metro * 100}%"></i><span>lower burden</span><span>higher burden</span></div>` : ""}
    ${t.silent_distress_flag ? `<p class="flag">Silent distress: high burden and modeled filings, but few or no open 311s. A reason to look harder.</p>` : ""}
    <p class="fine">Tract <span class="mono">${esc(g)}</span>. Eviction filings are modeled from county baselines, not this family's case.</p>${b.equity_note ? `<p class="fine">${esc(b.equity_note)}</p>` : ""}</div>`;
};
R.fallback = (b) => b.fallback?.needed ? `<div class="fallback"><p><span class="badge pending_income">Fallback on</span> No open record corroborates this block yet.</p><pre>${esc(b.fallback.draft_311_complaint)}</pre>${arr(b.fallback.photo_checklist).map((x) => `<div>☐ ${esc(x)}</div>`).join("")}</div>` : "";
R.boundary = (b) => `<div class="boundary"><b>What this cannot prove</b>${esc(b.evidence_boundary || "311 records are block-level, not unit-level. Eviction numbers are modeled. Intake facts are the tenant's account.")}</div>`;

/* ---------------- case view ---------------- */
function renderSide() {
  const mine = cases.filter((c) => c.owner === me), rest = cases.filter((c) => c.owner !== me);
  const item = (c) => { const s = status(c), h = hoursOf(c); return `<div class="sc ${current && current.id === c.id ? "on" : ""}" data-id="${c.id}"><div class="t">${esc(c.title)}</div><div class="m"><span class="st-chip ${s.cls}">${s.label}</span>${avatar(c.owner)}${h != null ? `<span class="hclock ${h <= 72 ? "urgent" : ""}">${Math.floor(h / 24)}d ${Math.round(h % 24)}h</span>` : ""}</div></div>`; };
  $("#side").innerHTML = `<div class="sh"><button class="back" id="back">← All cases</button><button class="btno" id="new2">+ New</button></div>
    <div class="grp">Mine</div>${mine.map(item).join("") || '<div class="cs" style="padding:0 8px">None</div>'}<div class="grp">Rest of the desk</div>${rest.map(item).join("")}`;
  $("#back").onclick = showHome; $("#new2").onclick = () => $("#newBtn").click();
  $("#side").querySelectorAll(".sc").forEach((x) => (x.onclick = () => openCase(x.dataset.id)));
}
function paintHead(c) {
  const h = hoursOf(c);
  $("#cTitle").textContent = c.title;
  $("#cSub").innerHTML = `${esc(c.sub || "")} · ${esc(blockOf(c))} · owner ${staff(c.owner).name}`;
  $("#cClock").innerHTML = h == null ? "" : `Hearing in <b>${Math.round(h)}h</b>`;
  $("#cHand").textContent = c.sent ? "✓ With attorney" : "Mark handed to attorney";
  $("#cBrief").hidden = !c.brief?.memo_markdown;
  $("#crumb").innerHTML = `/ <b>${esc(c.title)}</b>`;
  if (c.brief) { $("#ctx").classList.add("show"); $("#ctx").innerHTML = R.slots(c.brief); }
}

const TOOL = {
  extract_intake: ["Read and redact the intake", "extract_intake"],
  rewrite_for_search: ["Rewrite into inspector language", "rewrite_for_search"],
  search_block_evidence: ["Vector search 311 records", "AI.EMBED + VECTOR_SEARCH"],
  search_complaints: ["Vector search 311 records", "AI.EMBED + VECTOR_SEARCH"],
  get_tract_context: ["Neighborhood context", "tract_context"],
  get_equity_summary: ["Read the equity summary", "precomputed audit"],
  evidence_filter: ["Eligibility filter", "residential · open · on this block"],
  grounding_check: ["Grounding check", "every ID in a tool result"],
  assemble_brief: ["Apply fund rules and assemble the brief", "assemble_brief (Python)"],
};
const FOLLOWUPS = [
  "Why did you exclude the boiler shutdown complaint?",
  "Which statute covers withholding rent for heat and electrical hazards?",
  "Which fund still fits, and does it need an open habitability case?",
  "How severe is eviction pressure in this tract compared with the metro?",
  "Draft the intake memo for the attorney tonight.",
];

function openCase(id) {
  const c = cases.find((x) => x.id === id); current = c; const my = ++token;
  show("case"); renderSide(); paintHead(c);
  $("#cHand").onclick = () => { c.sent = !c.sent; paintHead(c); renderSide(); };
  $("#cBrief").onclick = () => openBrief(c);
  const wrap = $("#wrap"), main = $("#main");
  wrap.innerHTML = ""; $("#fus").innerHTML = ""; $("#input").value = ""; $("#files").textContent = "";
  if (!c.brief) { $("#ctx").classList.remove("show"); $("#ctx").innerHTML = ""; }
  const live = () => my === token;
  const scroll = () => main.scrollTo({ top: main.scrollHeight, behavior: "smooth" });
  const turn = (cls, html) => { const d = document.createElement("div"); d.className = "turn " + cls; d.innerHTML = html; wrap.appendChild(d); scroll(); return d; };
  const agentTurn = (inner) => turn("agent", `<div class="av"><i></i>Navigator</div>${inner}`);
  const cardsFor = (b, host) => {
    const card = (t, src, html) => { if (!html) return; const el = document.createElement("div"); el.className = "card"; el.innerHTML = `${t ? `<h4>${t}<span class="src mono">${src}</span></h4>` : ""}${html}`; host.appendChild(el); };
    card("311 evidence", "search_complaints · eligible = true", R.evidence(b));
    card("Thrown back", "exclusion_reason", arr(b.excluded).length ? R.excluded(b) : "");
    card("When the record is silent", "fallback", R.fallback(b));
    card("Law that may apply", "raw_statute_text", R.law(b));
    card("Relief funds", "assemble_brief · rule-decided", R.funds(b));
    card("Neighborhood", "tract_context", R.tract(b));
    card("", "", R.boundary(b));
    const o = document.createElement("div"); o.className = "openbrief"; o.innerHTML = `<button class="btnp">Open the brief for the attorney →</button><span class="muted" style="font-size:13px">DRAFT for paralegal review</span>`; o.querySelector("button").onclick = () => openBrief(c); host.appendChild(o);
  };
  const sayText = (t) => {
    const ask = /\?\s*$/.test(t.trim());
    const html = esc(t).split(/\n+/).map((p) => `<p>${p}</p>`).join("");
    return agentTurn(ask ? `<div class="ask"><div class="q">${html}</div></div>` : `<div class="txt">${html}</div>`);
  };
  const chips = (list) => {
    $("#fus").innerHTML = list.map((q, i) => `<button class="chip" data-i="${i}">${esc(q)}</button>`).join("");
    $("#fus").querySelectorAll(".chip").forEach((b) => (b.onclick = () => send(list[b.dataset.i])));
  };
  const suggest = () => {
    const b = c.brief, t = c.lastText || "";
    if (/block|street|address/i.test(t) && !b?.intake?.block_address) return chips(["2700 block of Decatur Avenue in the Bronx", "Block not known, search the whole city"]);
    if (arr(b?.funds).some((f) => f.status === "pending_income") || /income|FPL|poverty/i.test(t)) return chips(["Household income is at or below 200% FPL", "Household income is above 200% FPL", ...(b?.memo_markdown ? FOLLOWUPS.slice(0, 2) : [])]);
    if (b?.memo_markdown) return chips(FOLLOWUPS);
    $("#fus").innerHTML = "";
  };

  // Replay what this case already holds.
  for (const t of c.turns) {
    if (t.user) turn("user", t.voice ? voiceBubble(t.voice) : `<div class="b">${esc(t.user)}</div>`);
    if (t.steps) { const d = agentTurn(progressHTML("Agent run", t.steps, true)); bindAct(d); if (t.brief) cardsFor(t.brief, d.querySelector(".cards")); }
    if (t.text) sayText(t.text);
    if (t.error) agentTurn(`<div class="err">${esc(t.error)}</div>`);
  }
  if (c.turns.length && live()) { const r = document.createElement("div"); r.className = "resume"; r.textContent = `Picked up where ${c.owner === me ? "you" : staff(c.owner).name} left off · ${c.updated}`; wrap.appendChild(r); }
  if (!c.intake && c.voice) {
    wrap.innerHTML = `<div class="hero"><h1 class="serif">Voice intake</h1><p>Tap the microphone and tell me what the family told you. I'll ask for anything I'm missing out loud, and you answer out loud. The audio is heard once and never stored.</p></div>`;
  } else if (!c.intake) {
    wrap.innerHTML = `<div class="hero"><h1 class="serif">New intake</h1><p>Type what the family told you. I'll ask for what's missing before I search, and show every step.</p></div>`;
    $("#fus").innerHTML = `<button class="chip" id="ex">Thursday 3:40pm — README example</button>`;
    $("#ex").onclick = () => { $("#input").value = "Mother of two came in at 3:40 with a three-day nonpayment notice. She lives on the 400 block in her neighborhood. Radiators ice cold for two weeks, water from upstairs dripping near the kitchen fuse box. Court is Monday 9am."; $("#input").focus(); };
  } else suggest();
  $("#input").placeholder = c.intake ? "Answer, or ask anything about this case" : "What did the family tell you?";
  setTimeout(() => main.scrollTo({ top: main.scrollHeight }), 0);

  // Voice mode
  let rec = null, recState = "idle";
  const mic = $("#mic"), vstate = $("#vstate");
  const setMic = (st, label) => { recState = st; mic.className = "mic " + (st === "idle" ? "" : st); vstate.textContent = label; };
  $("#vdock").hidden = !c.voice; $("#tbox").hidden = !!c.voice;
  $("#typeInstead").onclick = () => { $("#tbox").hidden = !$("#tbox").hidden; };
  if (c.voice) setMic("idle", c.intake ? "Tap to answer" : "Tap to talk");
  const startRec = async () => {
    if (!live() || c.running || recState === "rec") return;
    try {
      speechSynthesis?.cancel?.();
      rec = createRecorder({ canvas: $("#wave"), onSilence: () => $("#handsfree").checked && stopRec() });
      await rec.start(); setMic("rec", "Listening… tap to send");
    } catch (e) { setMic("idle", "Microphone not available: " + e.message); }
  };
  const stopRec = async () => {
    if (recState !== "rec" || !rec) return;
    setMic("busy", "Sending to the agent…");
    const r = await rec.stop(); rec = null;
    if (!r.heard || r.secs < 0.8) { setMic("idle", "I didn't hear anything. Tap to try again"); return; }
    send(null, r);
  };
  mic.onclick = () => (recState === "rec" ? stopRec() : recState === "idle" ? startRec() : null);
  c.startRec = startRec;
  if (qs.has("debug")) window.__voiceSend = (blob, secs = 6) => send(null, { blob, secs, bars: Array.from({ length: 28 }, () => 0.2 + Math.random() * 0.6), heard: true });

  let files = [];
  $("#file").onchange = (e) => { files = [...e.target.files]; $("#files").textContent = files.length ? `${files.length} file${files.length > 1 ? "s" : ""} attached` : ""; };
  $("#send").onclick = () => { const t = $("#input").value.trim(); if (t) send(t); };

  async function send(text, voice = null) {
    if (c.running) return;
    if (voice) { text = "Voice turn from the intake desk (audio attached). Listen to it as the paralegal's message for this case."; files = [new File([voice.blob], "voice.wav", { type: "audio/wav" })]; }
    if (!c.intake && voice) { c.intake = "(voice)"; c.sub = "voice conversation"; wrap.innerHTML = ""; }
    if (!c.intake) { c.intake = text; c.title = text.split(/[.!?]/)[0].slice(0, 48) || "New intake"; c.sub = "intake started"; wrap.innerHTML = ""; }
    $("#input").value = ""; $("#fus").innerHTML = "";
    const T = { user: text, steps: [], voice: voice ? { secs: voice.secs, bars: voice.bars } : null }; c.turns.push(T);
    c.running = true; c.updated = "just now"; renderSide(); $("#send").disabled = true;
    turn("user", T.voice ? voiceBubble(T.voice) : `<div class="b">${esc(text)}</div>`);
    T.steps.push(T.voice ? { key: "read", label: "Listen to the audio and check what's missing", tool: "Gemini audio understanding", status: "run", detail: "audio heard once, not stored" } : { key: "read", label: "Read the message and check what's missing", tool: "agent", status: "run", detail: "" });
    const d = agentTurn(progressHTML("Agent working", T.steps, false)); bindAct(d);
    const t0 = Date.now(); const timer = setInterval(() => { const tm = d.querySelector(".tm"); if (tm) tm.textContent = ((Date.now() - t0) / 1000).toFixed(1) + "s"; }, 100);
    const repaint = () => { if (!live()) return; d.querySelector("ol").innerHTML = stepsHTML(T.steps); const r = T.steps.find((s) => s.status === "run"); d.querySelector(".now").textContent = r ? r.label + "…" : "Agent working…"; scroll(); };
    const doneFirst = () => { const r = T.steps.find((s) => s.key === "read"); if (r && r.status === "run") r.status = "done"; };
    const sent = files; files = []; $("#files").textContent = "";
    try {
      const out = await (isFixtures(cfg) ? fixtureRun(text, T, repaint) : runAgent(cfg, {
        text, files: sent, sessionId: c.sessionId,
        onTool: (name, phase, args) => {
          doneFirst();
          if (phase === "run") { const [label, tool] = TOOL[name] || [name.replace(/_/g, " "), name]; T.steps.push({ key: name, label, tool, status: "run", detail: name === "search_block_evidence" && args?.query ? "query: " + String(args.query).slice(0, 140) : "" }); }
          else { const s = T.steps.find((x) => x.key === name && x.status === "run"); if (s) s.status = "done"; }
          repaint();
        },
        onBrief: (b) => {
          doneFirst();
          c.brief = b;
          for (const tr of arr(b.trace)) {
            const have = T.steps.filter((s) => s.key === tr.step);
            if (!have.length && ["rewrite_for_search", "evidence_filter", "grounding_check"].includes(tr.step)) { const [label, tool] = TOOL[tr.step]; T.steps.push({ key: tr.step, label, tool, status: tr.status === "running" ? "run" : "done", detail: tr.why || "" }); }
            const s = have.find((x) => !x.detail) || null; if (s && tr.why) s.detail = tr.why;
          }
          if (live()) paintHead(c);
          repaint();
        },
      }));
      c.sessionId = out.sessionId || c.sessionId;
      for (const s of T.steps) s.status = "done";
      T.text = out.lastText || ""; c.lastText = T.text;
      const fresh = out.brief && out.brief.memo_markdown && out.brief !== T.prevBrief;
      if (fresh && T.steps.length > 1) T.brief = out.brief;
      c.lastAsk = /\?\s*$/.test(T.text.trim());
    } catch (e) {
      for (const s of T.steps) if (s.status === "run") s.status = "fail";
      T.error = `The agent call failed: ${e.message}. Nothing was answered from it.`;
    }
    clearInterval(timer); c.running = false; c.updated = "just now";
    if (!live()) return;
    $("#send").disabled = false;
    d.querySelector(".act").classList.add("fin");
    d.querySelector(".now").textContent = `${T.error ? "Stopped" : "Done"} · ${T.steps.length} step${T.steps.length > 1 ? "s" : ""}`;
    repaint(); d.querySelector(".now").textContent = `${T.error ? "Stopped" : "Done"} · ${T.steps.length} step${T.steps.length > 1 ? "s" : ""}`;
    if (T.brief) { cardsFor(T.brief, d.querySelector(".cards")); d.querySelector(".act").classList.add("collapsed"); }
    if (T.text) sayText(T.text);
    if (T.error) agentTurn(`<div class="err">${esc(T.error)}</div>`);
    if (c.voice && c.title === "Voice intake" && arr(c.brief?.intake?.hazards).length) c.title = "Voice: " + arr(c.brief.intake.hazards).map(pretty).join(", ");
    paintHead(c); renderSide(); suggest(); scroll();
    if (c.voice) {
      const doneBrief = !!c.brief?.memo_markdown && !c.lastAsk && !arr(c.brief.funds).some((f) => f.status === "pending_income");
      if ($("#speak").checked && T.text) { setMic("speak", "Speaking the reply…"); await speak(T.text); }
      if (!live()) return;
      setMic("idle", doneBrief ? "Brief ready. Tap to ask a follow-up" : arr(c.brief?.funds).some((f) => f.status === "pending_income") ? "Tap and tell me the household income" : "Tap to answer");
      if ($("#handsfree").checked && !doneBrief && !T.error) startRec();
    }
  }
}
function voiceBubble(v) {
  const m = Math.floor(v.secs / 60), sec = String(Math.round(v.secs % 60)).padStart(2, "0");
  return `<div class="b vbub"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/></svg><span class="bars">${arr(v.bars).map((x) => `<i style="height:${Math.max(3, Math.round(x * 22))}px"></i>`).join("")}</span><span>${m}:${sec}</span></div>`;
}
function stepsHTML(steps) {
  return steps.map((s) => `<li class="st ${s.status === "fail" ? "run" : s.status}"><span class="l">${esc(s.label)}</span><span class="tool mono">${esc(s.tool)}</span><div class="det"><span>${esc(s.status === "fail" ? "failed" : s.detail || "")}</span></div></li>`).join("");
}
function progressHTML(title, steps, fin) {
  return `<div class="act ${fin ? "fin collapsed" : ""}"><div class="act-h"><span class="spin"></span><span class="now">${fin ? `${title} · ${steps.length} steps` : title + "…"}</span><span class="tm">${fin ? "" : "0.0s"}</span><span class="chev">▾</span></div><ol>${stepsHTML(steps)}</ol></div><div class="cards"></div>`;
}
function bindAct(d) { const a = d.querySelector(".act"); if (a) a.querySelector(".act-h").onclick = () => a.classList.toggle("collapsed"); }

// Offline demo (?agent=fixtures): replays scenario A's real agent output.
async function fixtureRun(text, T, repaint) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { brief } = await loadFixture("A");
  for (const tr of arr(brief.trace)) { const [label, tool] = TOOL[tr.step] || [tr.step, tr.step]; T.steps.forEach((s) => (s.status = "done")); T.steps.push({ key: tr.step, label, tool, status: "run", detail: tr.why || "" }); repaint(); await sleep(500); }
  return { brief, lastText: "Offline demo: this is scenario A's saved brief." };
}

/* ---------------- brief document ---------------- */
function openBrief(c) {
  const b = c.brief; if (!b) return;
  token++; show("brief"); $("#crumb").innerHTML = `/ ${esc(c.title)} / <b>Brief</b>`;
  const ev = arr(b.evidence), f = arr(b.funds), lvl = b.evidence_strength?.level || "none";
  const el = f.filter((x) => x.status === "eligible"), pend = f.filter((x) => x.status.startsWith("pending"));
  const same = b.evidence_strength?.inputs?.eligible_same_block ?? 0;
  const lead = (lvl === "strong" ? "Open violations on file for this block are consistent with the tenant's account"
    : lvl === "moderate" ? "Open violations nearby partly match the tenant's account"
    : "No open residential 311 record matches this block, which is a reason to look harder, not proof either way")
    + (el.length ? `, and ${el.length} relief fund${el.length > 1 ? "s pass" : " passes"} the rules.` : ".")
    + (pend.length ? ` ${pend.length} more wait on ${pend.some((x) => x.status === "pending_income") ? "income" : "papers"}.` : "");
  const notes = [];
  const pts = [];
  if (ev.length) { notes.push(ev.slice(0, 3).map((e) => e.request_id).join(", ") + (ev.length > 3 ? ` and ${ev.length - 3} more` : "")); pts.push(["g", "✓", `${same || ev.length} open housing record${(same || ev.length) > 1 ? "s are" : " is"} on file ${same ? "for this block" : "in this tract"}.<sup>${notes.length}</sup>`, "They describe the block, not the apartment. Confirm they're the tenant's building."]); }
  else pts.push(["r", "!", "No open residential 311 complaint matches this block.", b.fallback?.needed ? "A draft 311 complaint and a photo checklist are in the details below." : ""]);
  const rd = arr(b.screening).find((s) => s.rule === "rent_demand_14_day");
  if (rd && rd.result !== "pass" && arr(b.statutes).some((s) => s.statute_section_id === "STAT-NY-02")) { notes.push("STAT-NY-02"); pts.push(["a", "!", `Check the notice against the 14-day written rent demand.<sup>${notes.length}</sup>`, b.intake?.notice?.type ? `Per the intake: ${pretty(b.intake.notice.type)}.` : ""]); }
  if (f.length) { notes.push(f.map((x) => x.bulletin_id).join(", ")); const top = el[0] || f[0]; pts.push([el.length ? "g" : "a", "$", `${el.length} of ${f.length} funds pass the rules${top && el.length ? `; first is ${esc(top.program_name)}, up to ${money(top.max_usd)}` : ""}.<sup>${notes.length}</sup>`, pend.length ? `${pend.map((x) => x.bulletin_id).join(", ")} wait on ${pend.some((x) => x.status === "pending_income") ? "income" : "papers"}.` : ""]); }
  if (b.tract?.silent_distress_flag) pts.push(["a", "~", "This tract shows silent distress: high burden, few 311 calls.", "A reason to look harder, not proof."]);
  const todos = [...arr(b.next_steps?.days_0_3), ...arr(b.next_steps?.days_4_14)].slice(0, 4);
  const h = hoursOf(c);
  $("#bdoc").innerHTML = `
    <div class="bbar"><a id="bback">← Back to the case</a><span>· ${new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</span>
      <div class="r"><button class="pillbtn btno" id="bprint">Print / PDF</button><button class="pillbtn btno" id="bcopy">Copy memo</button></div></div>
    <div class="paper">
      <div class="meta"><span>Brief for the attorney</span><span class="draft">DRAFT for paralegal review</span></div>
      <div class="lead">${esc(lead)}</div>
      <div class="bsub">${esc(arr(b.intake?.hazards).map(pretty).join(", "))} · ${esc(blockOf(c))}${b.intake?.borough ? ", " + esc(b.intake.borough) : ""}${h != null ? ` · hearing in <b style="color:var(--red)">${Math.round(h)}h</b>` : ""}</div>
      <div class="limitbox"><b>What this can't prove.</b> ${esc(b.evidence_boundary || "")}</div>
      ${pts.map(([cl, ic, t, sm]) => `<div class="pt"><span class="ic ${cl}">${ic}</span><div>${t}${sm ? `<small>${esc(sm)}</small>` : ""}</div></div>`).join("")}
      ${todos.length ? `<div class="todo"><h4>${h != null && h <= 72 ? "Before the hearing" : "Next steps"}</h4>${todos.map((t) => `<label><input type="checkbox"> <span>${esc(t)}</span></label>`).join("")}</div>` : ""}
      <details class="first"><summary>Evidence <span class="c">${ev.length} kept · ${arr(b.excluded).length} left out</span></summary><div>${R.evidence(b)}${R.excluded(b)}</div></details>
      ${b.fallback?.needed ? `<details><summary>Draft 311 complaint <span class="c">not filed</span></summary><div>${R.fallback(b)}</div></details>` : ""}
      <details><summary>Law <span class="c">${arr(b.statutes).length} sections</span></summary><div>${R.law(b)}</div></details>
      <details><summary>Funds <span class="c">${el.length} of ${f.length} pass the rules</span></summary><div>${R.funds(b)}</div></details>
      <details><summary>Neighborhood <span class="c">${b.tract?.rent_burden_pctile_in_metro != null ? Math.round(b.tract.rent_burden_pctile_in_metro * 100) + "th percentile rent burden" : ""}</span></summary><div>${R.tract(b)}</div></details>
      ${arr(b.attorney_options).length ? `<details><summary>Options for the attorney <span class="c">${arr(b.attorney_options).length}</span></summary><div><ul>${arr(b.attorney_options).map((o) => `<li>${esc(o)}</li>`).join("")}</ul></div></details>` : ""}
      <details><summary>Full memo <span class="c">memo_markdown</span></summary><div class="memo">${md(b.memo_markdown)}</div></details>
      <div class="bfoot">${notes.map((n, i) => `<b>${i + 1}</b> ${esc(n)}`).join(" · ")}</div>
    </div>`;
  $("#bback").onclick = () => openCase(c.id);
  $("#bprint").onclick = () => window.print();
  $("#bcopy").onclick = () => navigator.clipboard.writeText(b.memo_markdown || "");
  $("#brief").scrollTop = 0;
}

/* ---------------- boot ---------------- */
async function boot() {
  paintMe();
  for (const s of SEEDS) {
    try {
      const { brief } = await loadFixture(s.l);
      cases.push({ id: "s" + s.l, title: s.title, sub: brief.intake?.notice?.type ? `notice: ${pretty(brief.intake.notice.type)}` : "no court papers", owner: s.owner, updated: s.updated, sent: !!s.sent,
        intake: brief.intake?.summary, brief, sessionId: null,
        turns: [{ user: brief.intake?.summary, steps: arr(brief.trace).map((t) => ({ key: t.step, label: (TOOL[t.step] || [t.step])[0], tool: (TOOL[t.step] || [, t.step])[1], status: "done", detail: t.why || "" })), brief, text: "" }] });
    } catch { /* fixture missing: skip the seed */ }
  }
  renderHome();
  const conn = $("#conn");
  if (isFixtures(cfg)) { conn.textContent = "offline demo (fixtures)"; return; }
  try { await listApps(cfg); conn.textContent = "● agent connected"; conn.className = "conn ok"; }
  catch { conn.textContent = "● agent unreachable"; conn.className = "conn bad"; }
}
$("#input").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#send").click(); } });
boot();
