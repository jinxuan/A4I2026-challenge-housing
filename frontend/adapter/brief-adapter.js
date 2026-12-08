// Brief → page adapter for Monday Navigator.
//
// The agent writes ONE session-state key, `brief`, holding the Brief JSON
// (PLAN.md "Brief JSON contract"; agent/brief.py is the source of truth).
// This module maps it onto the six step pages. It is plain ES module JS so the
// static site and `node --test` share it.
//
// It only reads whitelisted contract fields, so anything extra the agent sends
// (names, language, unit numbers) never reaches a page.

export const MISSING = "Not found in the data";
export const DRAFT_LABEL = "DRAFT for paralegal review";
export const EMPTY_EVIDENCE = "No open residential 311 complaint matches this block.";
export const STANDING_BOUNDARY =
  "311 records are block-level, not unit-level. Eviction numbers are modeled baselines, not this tenant's docket. Facts from the intake are the tenant's account; the attorney must verify them.";

export const STEPS = [
  { id: "triage", label: "Intake & triage", trace: /extract|screen|rewrite|intake/i, has: (b) => !!b.intake },
  { id: "corroboration", label: "311 corroboration", trace: /search|evidence/i, has: (b) => "evidence" in b || "excluded" in b },
  { id: "matches", label: "Statute & relief match", trace: /assemble|statute|fund|law/i, has: (b) => "funds" in b || "statutes" in b },
  { id: "tract", label: "Tract context", trace: /tract/i, has: (b) => "tract" in b },
  { id: "grounding", label: "Grounding check", trace: /grounding|post.?check/i, has: (b) => !!b.memo_markdown },
  { id: "brief", label: "Brief", trace: /memo|^brief/i, has: (b) => !!b.memo_markdown },
];

export const SCENARIOS = ["A", "B", "C", "D", "E", "F"].map((l) => ({
  letter: l,
  caseId: `CASE-${l}`,
  tenantLabel: `Tenant ${l}`,
  fixture: `fixtures/brief-${l}.json`,
}));

export const STATUTE_IDS = ["STAT-NY-01", "STAT-NY-02", "STAT-NY-03"];
export const FUND_IDS = ["BUL-NY-01", "BUL-NY-02", "BUL-NY-03", "BUL-NY-04"];

const CRITERIA = {
  eligible: "met",
  ineligible: "unmet",
  pending_documents: "needs_document",
  pending_income: "needs_income",
};

const ID_PATTERN = /\b(NYC-\d+|DECOY-[A-Z]+-\d+|STAT-[A-Z]+-\d+|BUL-[A-Z]+-\d+|\d{11})\b/g;

// ---------- helpers ----------
const arr = (v) => (Array.isArray(v) ? v : []);
const str = (v) => (v === null || v === undefined || v === "" ? MISSING : String(v));
const isDecoy = (id) => typeof id === "string" && id.startsWith("DECOY-");

export function clockBand(hours) {
  if (typeof hours !== "number") return null;
  if (hours <= 72) return "days_0_3";
  if (hours <= 14 * 24) return "days_4_14";
  return "days_15_plus";
}

// While assemble_brief is running, the brief is provisional (agent lane).
export const isProvisional = (b) =>
  arr(b?.trace).some((t) => t.step === "assemble_brief" && t.status === "running");

// ---------- session ----------
export function readBriefFromSession(session) {
  const raw = session?.state?.brief;
  if (raw === undefined || raw === null) return null;
  if (typeof raw === "string") {
    try { return JSON.parse(raw); } catch { return null; }
  }
  return raw;
}

// ---------- grounding ----------
export function groundingCheck(b) {
  const kinds = new Map();
  for (const e of arr(b.evidence)) kinds.set(e.request_id, "311 evidence");
  for (const x of arr(b.excluded)) {
    kinds.set(x.request_id, "excluded 311");
    // IDs quoted inside a tool-returned reason ("record tract 36005018900") are grounded too.
    for (const id of String(x.exclusion_reason || "").match(ID_PATTERN) || []) if (!kinds.has(id)) kinds.set(id, "in an exclusion_reason");
  }
  for (const s of arr(b.statutes)) kinds.set(s.statute_section_id, "statute");
  for (const f of arr(b.funds)) kinds.set(f.bulletin_id, "fund");
  const geoid = b.intake?.census_tract_geoid;
  if (geoid) kinds.set(geoid, "tract");

  const text = [b.memo_markdown, b.fallback?.draft_311_complaint].filter(Boolean).join("\n");
  const seen = [...new Set(text.match(ID_PATTERN) || [])];
  const cited = seen.map((id) => ({ id, kind: kinds.get(id) || null, grounded: kinds.has(id) }));
  const ungrounded = cited.filter((c) => !c.grounded).map((c) => c.id);
  return { cited, ungrounded, ok: ungrounded.length === 0 };
}

// ---------- pages ----------
function steps(b) {
  const trace = arr(b.trace);
  return STEPS.map(({ id, label, trace: re, has }) => {
    const hits = trace.filter((t) => re.test(t.step || ""));
    let status = "pending";
    if (hits.some((t) => t.status === "running")) status = "running";
    else if (has(b) || hits.some((t) => t.status === "done")) status = "done";
    else if (hits.length && hits.every((t) => t.status === "skipped")) status = "skipped";
    return { id, label, status };
  });
}

function caseInfo(b, letter) {
  const i = b.intake || {};
  const residentialFail =
    i.household?.residential === false ||
    arr(b.screening).some((s) => /residential/i.test(s.rule || "") && s.result === "fail");
  return {
    caseId: letter ? `CASE-${letter}` : "CASE-LIVE",
    tenantLabel: letter ? `Tenant ${letter}` : "Tenant",
    block: str(i.block_address),
    borough: str(i.borough),
    hearingAt: i.hearing_at || null,
    hearingInHours: typeof i.hearing_in_hours === "number" ? i.hearing_in_hours : null,
    clockBand: clockBand(i.hearing_in_hours),
    flagForAttorney: residentialFail,
  };
}

function triage(b) {
  const i = b.intake || {};
  const n = i.notice || {};
  const h = i.household || {};
  return {
    sourceLabel: "Per the tenant's account and papers",
    summary: i.summary || MISSING,
    block: str(i.block_address),
    tract: str(i.census_tract_geoid),
    borough: str(i.borough),
    hearingAt: str(i.hearing_at),
    notice: {
      type: str(n.type),
      servedOn: str(n.served_on),
      daysGiven: str(n.days_given),
      rentOwedUsd: str(n.rent_owed_usd),
    },
    hazards: arr(i.hazards),
    household: {
      children: str(h.children),
      incomeBand: h.income_band || "unknown",
      residential: typeof h.residential === "boolean" ? h.residential : null,
    },
    urgency: { score: i.urgency?.score ?? null, reasons: arr(i.urgency?.reasons) },
    screening: arr(b.screening).map((s) => ({ rule: s.rule, result: s.result, effect: s.effect })),
  };
}

function corroboration(b) {
  const kept = [];
  const thrown = arr(b.excluded).map((x) => ({
    requestId: x.request_id,
    reason: x.exclusion_reason || MISSING,
    similarity: x.similarity ?? null,
  }));
  for (const e of arr(b.evidence)) {
    if (isDecoy(e.request_id)) {
      // Guard: a planted record must never show as evidence.
      if (!thrown.some((t) => t.requestId === e.request_id)) {
        thrown.push({ requestId: e.request_id, reason: "Planted record: held back by the front-end guard", similarity: e.similarity ?? null });
      }
      continue;
    }
    kept.push({
      requestId: e.request_id,
      blockAddress: str(e.block_address),
      complaintType: str(e.raw_complaint_type),
      inspectionStatus: str(e.inspection_status),
      similarity: e.similarity ?? null,
      sameBlock: !!e.same_block,
      weak: !!e.weak,
      whyRelevant: e.why_relevant || "",
    });
  }
  const s = b.evidence_strength || {};
  const level = isProvisional(b) ? "pending" : s.level || "none";
  return {
    kept,
    thrown,
    emptyMessage: kept.length ? null : EMPTY_EVIDENCE,
    scopeNote: "A 311 record shows conditions reported on the block, not in the tenant's unit.",
    strength: { level, rule: s.rule || "", inputs: { ...(s.inputs || {}) } },
  };
}

function matches(b) {
  const statutes = arr(b.statutes)
    .filter((s) => STATUTE_IDS.includes(s.statute_section_id))
    .map((s) => ({
      id: s.statute_section_id,
      citation: str(s.code_citation),
      title: str(s.ordinance_title),
      protection: s.protection || MISSING,
      appliesBecause: s.applies_because || "",
    }));
  const funds = arr(b.funds)
    .filter((f) => FUND_IDS.includes(f.bulletin_id))
    .map((f) => ({
      id: f.bulletin_id,
      program: str(f.program_name),
      agency: str(f.administering_agency),
      status: f.status,
      criteria: CRITERIA[f.status] || "unmet",
      why: f.why || "",
      maxUsd: typeof f.max_usd === "number" ? f.max_usd : null,
      intakeUrl: f.intake_url || null,
      rank: typeof f.rank === "number" ? f.rank : 99,
    }))
    .sort((x, y) => (x.status === "eligible" ? 0 : 1) - (y.status === "eligible" ? 0 : 1) || x.rank - y.rank);
  const procedureFlags = arr(b.screening)
    .filter((s) => s.result === "fail" && /procedure/i.test(s.effect || ""))
    .map((s) => s.effect);
  return { statutes, funds, procedureFlags };
}

function tract(b) {
  const t = b.tract || {};
  const ordinal = (v) => {
    if (typeof v !== "number") return MISSING;
    const n = Math.round(v * 100);
    const suf = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
    return `${n}${suf} percentile`;
  };
  const pct = (v) => (typeof v === "number" ? `${(v * 100).toFixed(1)}%` : MISSING);
  const rows = [
    { key: "severe_rent_burden_rate", label: "Severe rent burden (renters paying 50%+)", value: pct(t.severe_rent_burden_rate) },
    { key: "rent_burden_pctile_in_metro", label: "Rent-burden percentile in the metro", value: ordinal(t.rent_burden_pctile_in_metro) },
    { key: "annual_filings_modeled", label: "Eviction filings per year (modeled)", value: str(t.annual_filings_modeled) },
    { key: "open_residential_311_count", label: "Open residential 311 cases", value: str(t.open_residential_311_count) },
  ];
  return {
    geoid: b.intake?.census_tract_geoid ? String(b.intake.census_tract_geoid) : MISSING,
    rows,
    silentDistress: t.silent_distress_flag === true,
    silentDistressNote: t.silent_distress_flag === true
      ? "Silent-distress tract: a reason to look harder, not proof of a hazard."
      : null,
    provenance: t.provenance_note || MISSING,
  };
}

function grounding(b) {
  const g = groundingCheck(b);
  const traceNotes = arr(b.trace)
    .filter((t) => /grounding|post.?check/i.test(t.step || "") && t.why)
    .map((t) => t.why);
  return { ...g, traceNotes };
}

function brief(b) {
  const f = b.fallback || {};
  const ns = b.next_steps || {};
  return {
    draftLabel: DRAFT_LABEL,
    memoMarkdown: b.memo_markdown || "",
    nextSteps: { days_0_3: arr(ns.days_0_3), days_4_14: arr(ns.days_4_14), days_15_plus: arr(ns.days_15_plus) },
    attorneyOptions: arr(b.attorney_options),
    equityNote: b.equity_note || "",
    fallback: {
      needed: !!f.needed,
      draft311: f.draft_311_complaint || "",
      photoChecklist: arr(f.photo_checklist),
    },
    evidenceBoundary: b.evidence_boundary || STANDING_BOUNDARY,
  };
}

export function toPages(b, { caseLetter = null } = {}) {
  b = b || {};
  return {
    provisional: isProvisional(b),
    caseInfo: caseInfo(b, caseLetter),
    steps: steps(b),
    triage: triage(b),
    corroboration: corroboration(b),
    matches: matches(b),
    tract: tract(b),
    grounding: grounding(b),
    brief: brief(b),
  };
}
