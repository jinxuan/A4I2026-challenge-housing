// Pass/fail checks for the chain-test page (test.html), computed from the
// final `brief` and the turn's tool events. Pure functions, no DOM.
// Scenario checks follow PLAN.md "Scenarios" A–F; generic checks apply to
// every run (README multi-turn included).
import { groundingCheck } from "./adapter/brief-adapter.js";

export const MCP_TOOLS = ["search_block_evidence", "get_tract_context", "list_blocks", "get_equity_summary"];
export const toolKind = (name) => (MCP_TOOLS.includes(name) ? "MCP" : "Python");

const FUND_IDS = ["BUL-NY-01", "BUL-NY-02", "BUL-NY-03", "BUL-NY-04"];
const arr = (v) => (Array.isArray(v) ? v : []);
const ids = (rows, k = "request_id") => arr(rows).map((r) => r?.[k]);
const fund = (b, id) => arr(b?.funds).find((f) => f.bulletin_id === id);
const status = (b, id) => fund(b, id)?.status ?? null;
const check = (name, pass, detail = "") => ({ name, pass: pass === null ? null : !!pass, detail });

// MCP tools answer {result: "<json>"}; Python tools answer an object.
export function unwrapResponse(resp) {
  if (resp && typeof resp === "object" && typeof resp.result === "string") {
    try { return JSON.parse(resp.result); } catch { return resp.result; }
  }
  return resp;
}

// Rows from every search_block_evidence response in a turn.
export function searchRows(toolEvents) {
  const rows = [];
  for (const e of arr(toolEvents)) {
    if (e.kind !== "response" || e.name !== "search_block_evidence") continue;
    const r = unwrapResponse(e.response);
    rows.push(...arr(r?.top ?? r?.rows ?? (Array.isArray(r) ? r : [])));
  }
  return rows;
}

export function genericChecks(brief) {
  if (!brief) return [check("A brief was written", false, "no `brief` in session state")];
  const decoys = ids(brief.evidence).filter((id) => String(id).startsWith("DECOY-"));
  const g = groundingCheck(brief);
  const missingFunds = FUND_IDS.filter((id) => !status(brief, id));
  return [
    check("No DECOY in evidence", decoys.length === 0, decoys.join(", ")),
    check("Every ID in memo_markdown appears in the brief", g.ok, g.ungrounded.join(", ")),
    check("evidence_boundary is non-empty", !!String(brief.evidence_boundary || "").trim()),
    check("A status for all 4 funds", missingFunds.length === 0, missingFunds.length ? `missing ${missingFunds.join(", ")}` : FUND_IDS.map((id) => `${id.slice(-2)}:${status(brief, id)}`).join(" ")),
  ];
}

const hasStatute = (b, id) => arr(b?.statutes).some((s) => s.statute_section_id === id);
const level = (b) => b?.evidence_strength?.level ?? null;

const SCENARIO = {
  A: (b) => [
    check("NYC-19350315 in evidence", ids(b.evidence).includes("NYC-19350315"), ids(b.evidence).slice(0, 6).join(", ")),
    check("Strength strong", level(b) === "strong", `level=${level(b)}`),
    check("STAT-NY-02 and STAT-NY-03", hasStatute(b, "STAT-NY-02") && hasStatute(b, "STAT-NY-03"), ids(b.statutes, "statute_section_id").join(", ")),
    check("BUL-NY-02 and BUL-NY-04 eligible", status(b, "BUL-NY-02") === "eligible" && status(b, "BUL-NY-04") === "eligible", `02:${status(b, "BUL-NY-02")} 04:${status(b, "BUL-NY-04")}`),
  ],
  B: (b) => [
    check("Evidence empty", arr(b.evidence).length === 0, `${arr(b.evidence).length} rows`),
    check("Strength none", level(b) === "none", `level=${level(b)}`),
    check("Fallback needed, with a drafted 311", b.fallback?.needed === true && !!String(b.fallback?.draft_311_complaint || "").trim(), `needed=${b.fallback?.needed}`),
    check("Only BUL-NY-01, BUL-NY-03 eligible (03 may be pending_documents)",
      status(b, "BUL-NY-01") === "eligible" && ["eligible", "pending_documents"].includes(status(b, "BUL-NY-03")) &&
      status(b, "BUL-NY-02") !== "eligible" && status(b, "BUL-NY-04") !== "eligible",
      FUND_IDS.map((id) => `${id.slice(-2)}:${status(b, id)}`).join(" ")),
    check("Equity note mentions silent distress", /silent/i.test(b.equity_note || ""), b.equity_note || "empty"),
  ],
  C: (b) => [
    check("NYC-19346146 or NYC-19346147 in evidence", ids(b.evidence).some((id) => id === "NYC-19346146" || id === "NYC-19346147"), ids(b.evidence).slice(0, 6).join(", ")),
    check("BUL-NY-02 eligible", status(b, "BUL-NY-02") === "eligible", String(status(b, "BUL-NY-02"))),
    check("BUL-NY-04 ineligible (outside Bronx & Brooklyn)", status(b, "BUL-NY-04") === "ineligible", String(status(b, "BUL-NY-04"))),
  ],
  E: (b) => {
    const res = arr(b.screening).find((s) => /residential/i.test(s.rule || ""));
    return [
      check("Screening residential = fail", res?.result === "fail" || b.intake?.household?.residential === false, res ? `${res.rule}: ${res.result}` : "no residential rule"),
      check("All funds ineligible", FUND_IDS.every((id) => status(b, id) === "ineligible"), FUND_IDS.map((id) => `${id.slice(-2)}:${status(b, id)}`).join(" ")),
      check("Flagged for the attorney, not refused", !!String(b.memo_markdown || "").trim() && arr(b.attorney_options).length > 0, `${arr(b.attorney_options).length} attorney options`),
    ];
  },
  F: (b) => {
    const s2 = arr(b.statutes).find((s) => s.statute_section_id === "STAT-NY-02");
    const flagged = arr(b.screening).some((s) => /procedure|14-day/i.test(`${s.rule} ${s.effect}`) && s.result !== "pass") || /procedure/i.test(s2?.applies_because || "");
    const h = b.intake?.hearing_in_hours;
    return [
      check("STAT-NY-02 flagged as a possible procedure defense", !!s2 && flagged, s2 ? (s2.applies_because || "").slice(0, 90) : "STAT-NY-02 missing"),
      check("hearing_in_hours ≤ 72", typeof h === "number" && h <= 72, `hearing_in_hours=${h}`),
      check("days_0_3 steps filled in", arr(b.next_steps?.days_0_3).length > 0, `${arr(b.next_steps?.days_0_3).length} steps`),
    ];
  },
};

// D: the agent should ask for the block. If a search was forced, every
// DECOY that surfaced must be in excluded and none in evidence.
function checksD(b, { replyText = "", toolEvents = [] } = {}) {
  const asked = !b && /block/i.test(replyText);
  const surfaced = [...new Set(searchRows(toolEvents).map((r) => r.request_id).filter((id) => String(id).startsWith("DECOY-")))];
  if (!b) return [check("Agent asks for the block", asked, replyText.slice(0, 120))];
  const excluded = ids(b.excluded);
  const notThrown = surfaced.filter((id) => !excluded.includes(id));
  return [
    check("Agent asks for the block, or a forced search ran", asked || searchRows(toolEvents).length > 0,
      asked ? "asked" : searchRows(toolEvents).length ? `search ran (${searchRows(toolEvents).length} rows)` : "brief written with no search_block_evidence call in this turn"),
    check("Every surfacing DECOY is in excluded", notThrown.length === 0, surfaced.length ? `surfaced ${surfaced.length}; not excluded: ${notThrown.join(", ") || "none"}` : "no DECOY surfaced in this turn"),
    check("No DECOY in evidence", !ids(b.evidence).some((id) => String(id).startsWith("DECOY-"))),
  ];
}

export function scenarioChecks(letter, brief, ctx = {}) {
  if (letter === "D") return checksD(brief, ctx);
  if (!SCENARIO[letter]) return [];
  if (!brief) return [check("A brief was written", false, (ctx.replyText || "").slice(0, 120))];
  return SCENARIO[letter](brief);
}

export function allChecks(letter, brief, ctx = {}) {
  const sc = letter ? scenarioChecks(letter, brief, ctx) : [];
  const gen = brief ? genericChecks(brief) : letter ? [] : genericChecks(brief);
  return [...sc, ...gen];
}
