import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveConfig, unwrapBrief, isFixtures, DEFAULTS } from "../agent-client.js";
import { DEMO } from "../scenarios.js";

test("agent URL: query param, then config.js, then default", () => {
  assert.equal(resolveConfig("?agent=https://x.run.app/", { agentUrl: "http://cfg" }).agentUrl, "https://x.run.app");
  assert.equal(resolveConfig("", { agentUrl: "http://cfg" }).agentUrl, "http://cfg");
  assert.equal(resolveConfig("", {}).agentUrl, DEFAULTS.agentUrl);
  assert.equal(DEFAULTS.agentUrl, "http://127.0.0.1:8000");
});

test("fixtures mode", () => {
  assert.ok(isFixtures(resolveConfig("?agent=fixtures", {})));
  assert.ok(!isFixtures(resolveConfig("", {})));
});

test("unwrapBrief accepts a bare Brief, {brief} and an ADK session", () => {
  const b = { intake: { summary: "x" } };
  assert.deepEqual(unwrapBrief(b), b);
  assert.deepEqual(unwrapBrief({ brief: b }), b);
  assert.deepEqual(unwrapBrief({ state: { brief: JSON.stringify(b) } }), b);
  assert.equal(unwrapBrief({ state: { triage: {} } }), null);
});

test("demo intake text carries no names or unit numbers", () => {
  for (const s of DEMO) {
    assert.ok(s.intake.length > 0);
    assert.ok(!/\b(apt|apartment \d|unit \d|#\d)/i.test(s.intake), s.letter);
    assert.ok(!/\b(Mr|Mrs|Ms)\.?\s/.test(s.intake), s.letter);
  }
});

test("fixture lookup order: scenario_<l>, then <L>, then brief-<L>", async () => {
  const { fixturePaths } = await import("../agent-client.js");
  assert.deepEqual(fixturePaths("A"), ["fixtures/scenario_a.json", "fixtures/A.json", "fixtures/brief-A.json"]);
});
