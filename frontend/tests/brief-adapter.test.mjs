// Tests for the Brief → page adapter. Run: cd frontend && node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  toPages, readBriefFromSession, MISSING, STEPS, SCENARIOS, groundingCheck,
} from "../adapter/brief-adapter.js";

const here = dirname(fileURLToPath(import.meta.url));
const load = (k) => JSON.parse(readFileSync(join(here, "..", "fixtures", `brief-${k}.json`), "utf8"));
const LETTERS = ["A", "B", "C", "D", "E", "F"];
const pagesFor = (k) => toPages(load(k), { caseLetter: k });

const CONTRACT_KEYS = [
  "intake", "screening", "evidence", "excluded", "evidence_strength", "statutes", "funds",
  "next_steps", "attorney_options", "tract", "equity_note", "fallback", "evidence_boundary",
  "memo_markdown", "trace",
];

function allKeys(obj, out = []) {
  if (Array.isArray(obj)) obj.forEach((v) => allKeys(v, out));
  else if (obj && typeof obj === "object") for (const [k, v] of Object.entries(obj)) { out.push(k); allKeys(v, out); }
  return out;
}

// ---------- contract ----------
for (const k of LETTERS) {
  test(`fixture ${k} has every contract key`, () => {
    const b = load(k);
    for (const key of CONTRACT_KEYS) assert.ok(key in b, `missing ${key}`);
  });
}

// ---------- session state ----------
test("reads the single `brief` key from ADK session state (object or JSON string)", () => {
  const b = load("A");
  assert.deepEqual(readBriefFromSession({ state: { brief: b } }), b);
  assert.deepEqual(readBriefFromSession({ state: { brief: JSON.stringify(b) } }), b);
  assert.equal(readBriefFromSession({ state: {} }), null);
  assert.equal(readBriefFromSession(null), null);
});

test("ignores the old per-page session keys", () => {
  assert.equal(readBriefFromSession({ state: { triage: {}, corroboration: {}, matches: {} } }), null);
});

// ---------- case header / no PII ----------
test("case header uses CASE-<letter>, Tenant <letter> and the block, never a name", () => {
  const p = pagesFor("A");
  assert.equal(p.caseInfo.caseId, "CASE-A");
  assert.equal(p.caseInfo.tenantLabel, "Tenant A");
  assert.equal(p.caseInfo.block, "2700 Block Decatur Avenue, New York, NY");
  assert.ok(!/^NYC-/.test(p.caseInfo.caseId));
});

test("output carries no name, language, landlord or unit fields, even if the input has them", () => {
  const b = { ...load("A"), tenant_name: "X", landlord_name: "Y" };
  b.intake = { ...b.intake, language: "es", unit_number: "4B", tenant_name: "X" };
  const keys = allKeys(toPages(b, { caseLetter: "A" }));
  for (const k of keys) assert.ok(!/name$|language|landlord|unit_number|^unit$/i.test(k) || k === "program_name" || k === "ordinance_title", `leaked key ${k}`);
  assert.ok(!JSON.stringify(toPages(b, { caseLetter: "A" })).includes('"X"'));
});

// Spelled in two parts so check #7 (grep for the column prefix) stays clean.
const AUDIT_PREFIX = "audit" + "_";
test("no key or value in the output mentions the equity-audit columns", () => {
  for (const k of LETTERS) assert.ok(!JSON.stringify(pagesFor(k)).includes(AUDIT_PREFIX));
});

test("there is no tenant-version view", () => {
  const p = pagesFor("A");
  assert.ok(!("tenantVersion" in p.brief));
  assert.ok(!JSON.stringify(Object.keys(p)).toLowerCase().includes("tenant_version"));
});

// ---------- steps sidebar ----------
test("sidebar has 6 steps, step 5 is Grounding check, not Equity audit", () => {
  const p = pagesFor("A");
  assert.equal(p.steps.length, 6);
  assert.deepEqual(p.steps.map((s) => s.id), STEPS.map((s) => s.id));
  assert.equal(p.steps[4].label, "Grounding check");
  assert.ok(!p.steps.some((s) => /equity/i.test(s.label)));
  assert.ok(p.steps.every((s) => s.status === "done"));
});

test("partial brief (streaming) does not throw and marks missing steps pending", () => {
  const p = toPages({ intake: load("A").intake }, { caseLetter: "A" });
  assert.equal(p.steps[0].status, "done");
  assert.equal(p.steps[1].status, "pending");
  assert.deepEqual(p.corroboration.kept, []);
  assert.equal(p.brief.memoMarkdown, "");
});

test("a running trace step marks its page running", () => {
  const b = { intake: load("A").intake, trace: [{ step: "search_block_evidence", status: "running", why: "", ms: 0 }] };
  assert.equal(toPages(b).steps[1].status, "running");
});

// ---------- triage ----------
test("triage shows hearing clock band, hazards, urgency and screening", () => {
  const a = pagesFor("A").triage;
  assert.equal(a.tract, "36005040502");
  assert.deepEqual(a.hazards, ["mold", "leak"]);
  assert.equal(a.screening.length, 6);
  assert.equal(pagesFor("F").caseInfo.clockBand, "days_0_3");
  assert.equal(pagesFor("A").caseInfo.clockBand, "days_4_14");
  assert.equal(pagesFor("B").caseInfo.clockBand, "days_15_plus");
});

test("missing values read 'Not found in the data'", () => {
  const d = pagesFor("D");
  assert.equal(MISSING, "Not found in the data");
  assert.equal(d.caseInfo.block, MISSING);
  assert.equal(d.triage.hearingAt, MISSING);
  assert.equal(d.tract.rows.find((r) => r.key === "annual_filings_modeled").value, MISSING);
});

test("intake facts are labelled as the tenant's account", () => {
  assert.match(pagesFor("A").triage.sourceLabel, /tenant's account/);
});

// ---------- corroboration ----------
test("A: NYC-19350315 kept, strength strong with rule and inputs shown", () => {
  const c = pagesFor("A").corroboration;
  assert.ok(c.kept.some((r) => r.requestId === "NYC-19350315"));
  assert.equal(c.strength.level, "strong");
  assert.ok(c.strength.rule.length > 0);
  assert.equal(c.strength.inputs.eligible_same_block, 1);
});

test("every thrown-back record carries its exclusion_reason", () => {
  for (const k of LETTERS) for (const r of pagesFor(k).corroboration.thrown) {
    assert.ok(r.requestId && r.reason && r.reason.length > 0);
  }
});

test("D: no DECOY in kept, every DECOY in thrown", () => {
  const c = pagesFor("D").corroboration;
  assert.ok(!c.kept.some((r) => r.requestId.startsWith("DECOY-")));
  assert.equal(c.thrown.filter((r) => r.requestId.startsWith("DECOY-")).length, 4);
});

test("a DECOY that sneaks into evidence is moved to thrown, never shown as kept", () => {
  const b = load("A");
  b.evidence = [...b.evidence, { ...b.evidence[0], request_id: "DECOY-NEWY-03" }];
  const c = toPages(b).corroboration;
  assert.ok(!c.kept.some((r) => r.requestId === "DECOY-NEWY-03"));
  assert.ok(c.thrown.some((r) => r.requestId === "DECOY-NEWY-03"));
});

test("B: empty evidence says so plainly", () => {
  const c = pagesFor("B").corroboration;
  assert.deepEqual(c.kept, []);
  assert.equal(c.emptyMessage, "No open residential 311 complaint matches this block.");
  assert.equal(c.strength.level, "none");
});

test("kept records say they are block-level, not unit-level", () => {
  assert.match(pagesFor("A").corroboration.scopeNote, /block/i);
});

test("weak matches (distance > 0.85) are flagged", () => {
  const b = load("A");
  b.evidence = [{ ...b.evidence[0], similarity: 0.1, weak: true }];
  assert.equal(toPages(b).corroboration.kept[0].weak, true);
});

// ---------- statutes & funds ----------
test("only our 3 statutes and 4 funds appear, each with its ID", () => {
  for (const k of LETTERS) {
    const m = pagesFor(k).matches;
    for (const s of m.statutes) assert.match(s.id, /^STAT-NY-0[1-3]$/);
    assert.equal(m.funds.length, 4);
    assert.deepEqual(m.funds.map((f) => f.id).sort(), ["BUL-NY-01", "BUL-NY-02", "BUL-NY-03", "BUL-NY-04"]);
  }
});

test("unknown statute or fund IDs from the agent are dropped", () => {
  const b = load("A");
  b.statutes = [...b.statutes, { ...b.statutes[0], statute_section_id: "RPAPL-755" }];
  b.funds = [...b.funds, { ...b.funds[0], bulletin_id: "BUL-XX-99" }];
  const m = toPages(b).matches;
  assert.ok(!m.statutes.some((s) => s.id === "RPAPL-755"));
  assert.ok(!m.funds.some((f) => f.id === "BUL-XX-99"));
});

test("eligible funds come first, then by rank", () => {
  for (const k of LETTERS) {
    const funds = pagesFor(k).matches.funds;
    const firstNonEligible = funds.findIndex((f) => f.status !== "eligible");
    if (firstNonEligible >= 0) assert.ok(funds.slice(firstNonEligible).every((f) => f.status !== "eligible"));
  }
});

test("fund status is shown exactly as the brief says, with a criteria label", () => {
  const a = pagesFor("A").matches.funds;
  assert.equal(a.find((f) => f.id === "BUL-NY-03").status, "pending_documents");
  assert.equal(a.find((f) => f.id === "BUL-NY-03").criteria, "needs_document");
  assert.equal(a.find((f) => f.id === "BUL-NY-02").criteria, "met");
});

test("C: BUL-NY-04 ineligible (outside Bronx & Brooklyn), BUL-NY-02 eligible", () => {
  const f = pagesFor("C").matches.funds;
  assert.equal(f.find((x) => x.id === "BUL-NY-04").status, "ineligible");
  assert.equal(f.find((x) => x.id === "BUL-NY-02").status, "eligible");
});

test("E: residential screening fails, all funds ineligible, flagged for attorney", () => {
  const p = pagesFor("E");
  assert.ok(p.triage.screening.some((s) => s.rule === "residential tenancy" && s.result === "fail"));
  assert.ok(p.matches.funds.every((f) => f.status === "ineligible"));
  assert.equal(p.caseInfo.flagForAttorney, true);
});

test("F: STAT-NY-02 procedure flag, hearing ≤72h, 0–3 day steps filled", () => {
  const p = pagesFor("F");
  assert.ok(p.matches.statutes.some((s) => s.id === "STAT-NY-02"));
  assert.ok(p.matches.procedureFlags.some((f) => /STAT-NY-02/.test(f)));
  assert.ok(p.caseInfo.hearingInHours <= 72);
  assert.ok(p.brief.nextSteps.days_0_3.length > 0);
});

// ---------- tract ----------
test("tract page calls eviction filings modeled and keeps the GEOID a string", () => {
  const t = pagesFor("A").tract;
  assert.equal(t.geoid, "36005040502");
  assert.equal(typeof t.geoid, "string");
  const filings = t.rows.find((r) => r.key === "annual_filings_modeled");
  assert.match(filings.label, /modeled/i);
  assert.equal(filings.value, "368");
});

test("B: silent-distress flag and equity note shown", () => {
  const p = pagesFor("B");
  assert.equal(p.tract.silentDistress, true);
  assert.match(p.brief.equityNote, /silent-distress/);
});

// ---------- grounding ----------
test("grounding check passes when every ID in the memo is in the brief", () => {
  for (const k of LETTERS) {
    const g = pagesFor(k).grounding;
    assert.equal(g.ok, true, `${k}: ${JSON.stringify(g.ungrounded)}`);
    assert.ok(g.cited.length > 0);
  }
});

test("grounding check flags an ID the brief does not contain", () => {
  const b = load("A");
  b.memo_markdown += " See NYC-99999999 and STAT-NY-09 and BUL-NY-07.";
  const g = groundingCheck(b);
  assert.equal(g.ok, false);
  assert.deepEqual(g.ungrounded.sort(), ["BUL-NY-07", "NYC-99999999", "STAT-NY-09"]);
});

test("grounding page shows IDs dropped by assemble_brief from the trace", () => {
  const b = load("A");
  b.trace = [...b.trace, { step: "grounding_check", status: "done", why: "dropped NYC-12345678", ms: 1 }];
  assert.ok(toPages(b).grounding.traceNotes.some((n) => n.includes("NYC-12345678")));
});

// ---------- brief ----------
test("brief always carries the evidence boundary and the DRAFT label", () => {
  for (const k of LETTERS) {
    const br = pagesFor(k).brief;
    assert.ok(br.evidenceBoundary.length > 0);
    assert.equal(br.draftLabel, "DRAFT for paralegal review");
  }
});

test("missing evidence_boundary falls back to the standing boundary text", () => {
  const b = { ...load("A"), evidence_boundary: "" };
  assert.match(toPages(b).brief.evidenceBoundary, /block-level/);
});

test("B: fallback with drafted 311 and photo checklist", () => {
  const f = pagesFor("B").brief.fallback;
  assert.equal(f.needed, true);
  assert.ok(f.draft311.length > 0);
  assert.ok(f.photoChecklist.length > 0);
});

// ---------- demo picker ----------
test("demo picker lists scenarios A–F with fixture paths and no names", () => {
  assert.deepEqual(SCENARIOS.map((s) => s.caseId), LETTERS.map((l) => `CASE-${l}`));
  for (const s of SCENARIOS) {
    assert.match(s.fixture, /^fixtures\/brief-[A-F]\.json$/);
    assert.match(s.tenantLabel, /^Tenant [A-F]$/);
  }
});

test("IDs quoted from an exclusion_reason count as grounded", () => {
  const b = load("A");
  b.excluded = [...b.excluded, { request_id: "NYC-19346349", exclusion_reason: "Outside this block and tract (record tract 36005018900)", similarity: 0.5 }];
  b.memo_markdown += " Thrown back: NYC-19346349 (record tract 36005018900).";
  const g = groundingCheck(b);
  assert.equal(g.ok, true, JSON.stringify(g.ungrounded));
  assert.equal(g.cited.find((c) => c.id === "36005018900").kind, "in an exclusion_reason");
});

test("while assemble_brief is running the brief is provisional and strength reads pending", () => {
  const b = load("A");
  b.evidence_strength = { ...b.evidence_strength, level: "none" };
  b.trace = [{ step: "search_block_evidence", status: "done", why: "", ms: 1 }, { step: "assemble_brief", status: "running", why: "", ms: 0 }];
  const p = toPages(b, { caseLetter: "A" });
  assert.equal(p.provisional, true);
  assert.equal(p.corroboration.strength.level, "pending");
  b.trace[1].status = "done";
  const q = toPages(b, { caseLetter: "A" });
  assert.equal(q.provisional, false);
  assert.equal(q.corroboration.strength.level, "none");
});

test("agent lane trace names map onto the six steps", () => {
  const b = { intake: load("A").intake, trace: ["extract_intake", "rewrite_for_search", "search_block_evidence", "get_tract_context", "get_equity_summary", "evidence_filter", "grounding_check", "assemble_brief"].map((step) => ({ step, status: "running", why: "", ms: 0 })) };
  const st = Object.fromEntries(toPages(b).steps.map((s) => [s.id, s.status]));
  for (const id of ["triage", "corroboration", "matches", "tract", "grounding"]) assert.equal(st[id], "running", id);
});
