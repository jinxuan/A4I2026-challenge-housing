// Tests for the chain-test page's check functions. Run: cd frontend && npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { genericChecks, scenarioChecks, allChecks, toolKind, unwrapResponse, searchRows } from "../checks.js";

const here = dirname(fileURLToPath(import.meta.url));
const load = (k) => JSON.parse(readFileSync(join(here, "..", "fixtures", `brief-${k}.json`), "utf8"));
const allPass = (cs) => cs.every((c) => c.pass === true);
const failing = (cs) => cs.filter((c) => c.pass !== true).map((c) => c.name);

test("each mock fixture passes its own scenario checks and the generic checks", () => {
  for (const k of ["A", "B", "C", "E", "F"]) {
    const cs = allChecks(k, load(k));
    assert.ok(allPass(cs), `${k}: ${failing(cs)}`);
  }
});

test("D with no brief passes when the agent asks for the block", () => {
  assert.ok(allPass(scenarioChecks("D", null, { replyText: "Which block is the building on? (Or say to search without a block.)" })));
  assert.ok(!allPass(scenarioChecks("D", null, { replyText: "Here is your brief." })));
});

test("D forced search: a surfacing DECOY missing from excluded fails", () => {
  const b = load("D");
  const toolEvents = [{ kind: "response", name: "search_block_evidence", response: { top: [{ request_id: "DECOY-NEWY-02" }, { request_id: "DECOY-NEWY-04" }] } }];
  const cs = scenarioChecks("D", b, { toolEvents });
  assert.equal(cs.find((c) => c.name === "Every surfacing DECOY is in excluded").pass, false);
  const ok = scenarioChecks("D", b, { toolEvents: [{ kind: "response", name: "search_block_evidence", response: { top: [{ request_id: "DECOY-NEWY-04" }] } }] });
  assert.equal(ok.find((c) => c.name === "Every surfacing DECOY is in excluded").pass, true);
});

test("A fails when NYC-19350315 is missing or strength is not strong", () => {
  const b = load("A");
  b.evidence = [];
  b.evidence_strength = { ...b.evidence_strength, level: "moderate" };
  const f = failing(scenarioChecks("A", b));
  assert.ok(f.includes("NYC-19350315 in evidence"));
  assert.ok(f.includes("Strength strong"));
});

test("C fails if BUL-NY-04 is eligible", () => {
  const b = load("C");
  b.funds = b.funds.map((f) => (f.bulletin_id === "BUL-NY-04" ? { ...f, status: "eligible" } : f));
  assert.ok(failing(scenarioChecks("C", b)).includes("BUL-NY-04 ineligible (outside Bronx & Brooklyn)"));
});

test("B fails if BUL-NY-02 is eligible or fallback has no draft", () => {
  const b = load("B");
  b.funds = b.funds.map((f) => (f.bulletin_id === "BUL-NY-02" ? { ...f, status: "eligible" } : f));
  b.fallback = { ...b.fallback, draft_311_complaint: "" };
  const f = failing(scenarioChecks("B", b));
  assert.ok(f.includes("Fallback needed, with a drafted 311"));
  assert.ok(f.some((n) => n.startsWith("Only BUL-NY-01")));
});

test("E fails if any fund is not ineligible", () => {
  const b = load("E");
  b.funds[0] = { ...b.funds[0], status: "eligible" };
  assert.ok(failing(scenarioChecks("E", b)).includes("All funds ineligible"));
});

test("F fails without the procedure flag or with a far hearing", () => {
  const b = load("F");
  b.screening = [];
  b.statutes = b.statutes.map((s) => ({ ...s, applies_because: "Tenant reports conditions." }));
  b.intake = { ...b.intake, hearing_in_hours: 120 };
  const f = failing(scenarioChecks("F", b));
  assert.ok(f.includes("STAT-NY-02 flagged as a possible procedure defense"));
  assert.ok(f.includes("hearing_in_hours ≤ 72"));
});

test("generic checks catch a DECOY in evidence, an ungrounded memo ID, a missing boundary and a missing fund", () => {
  const b = load("A");
  b.evidence = [...b.evidence, { ...b.evidence[0], request_id: "DECOY-NEWY-03" }];
  b.memo_markdown += " See NYC-99999999.";
  b.evidence_boundary = " ";
  b.funds = b.funds.slice(1);
  assert.deepEqual(failing(genericChecks(b)), [
    "No DECOY in evidence",
    "Every ID in memo_markdown appears in the brief",
    "evidence_boundary is non-empty",
    "A status for all 4 funds",
  ]);
});

test("generic checks fail plainly when there is no brief", () => {
  assert.deepEqual(failing(genericChecks(null)), ["A brief was written"]);
  assert.deepEqual(failing(allChecks(null, null)), ["A brief was written"]);
});

test("tool kind: the four Toolbox tools are MCP, the rest are Python", () => {
  for (const t of ["search_block_evidence", "get_tract_context", "list_blocks", "get_equity_summary"]) assert.equal(toolKind(t), "MCP");
  for (const t of ["extract_intake", "assemble_brief", "rewrite_for_search"]) assert.equal(toolKind(t), "Python");
});

test("MCP {result: json-string} responses are unwrapped; search rows are collected across calls", () => {
  assert.deepEqual(unwrapResponse({ result: '[{"a":1}]' }), [{ a: 1 }]);
  assert.deepEqual(unwrapResponse({ top: [] }), { top: [] });
  const rows = searchRows([
    { kind: "response", name: "search_block_evidence", response: { top: [{ request_id: "NYC-1" }] } },
    { kind: "call", name: "search_block_evidence", args: {} },
    { kind: "response", name: "search_block_evidence", response: { result: '{"top":[{"request_id":"DECOY-NEWY-01"}]}' } },
  ]);
  assert.deepEqual(rows.map((r) => r.request_id), ["NYC-1", "DECOY-NEWY-01"]);
});
