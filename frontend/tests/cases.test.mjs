import { test } from "node:test";
import assert from "node:assert/strict";
import { CASES, byId, stepsFor, appUrl, claimIssueUrl, bugIssueUrl, trackerUrl, REPO } from "../cases.js";

test("case ids are unique and every case has input and expected items", () => {
  const ids = CASES.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const c of CASES) {
    assert.match(c.id, /^TC-[A-Z0-9]+$/);
    assert.ok(c.input.trim(), c.id);
    assert.ok(c.expected.length > 0, c.id);
  }
});

test("covers the README story, its 7 questions and PLAN A–F", () => {
  for (const id of ["TC-R0", "TC-R1", "TC-R2", "TC-R3", "TC-R4", "TC-R5", "TC-R6", "TC-R7", "TC-A", "TC-B", "TC-C", "TC-D", "TC-E", "TC-F"]) assert.ok(byId(id), id);
});

test("README follow-ups chain in order and point at an existing case", () => {
  for (const c of CASES.filter((x) => x.after)) assert.ok(byId(c.after), c.id);
  assert.equal(byId("TC-R7").after, "TC-R6");
  assert.match(stepsFor(byId("TC-R3")).join(" "), /TC-R2/);
});

test("inputs carry no names or unit numbers", () => {
  for (const c of CASES) {
    assert.ok(!/\b(apt|unit \d|#\d)/i.test(c.input), c.id);
    assert.ok(!/\b(Mr|Mrs|Ms)\.?\s/.test(c.input), c.id);
  }
});

test("app link carries the agent and the case id", () => {
  const u = new URL(appUrl(byId("TC-A"), "https://agent.example"), "http://127.0.0.1:5173/");
  assert.equal(u.pathname, "/index.html");
  assert.equal(u.searchParams.get("case"), "TC-A");
  assert.equal(u.searchParams.get("agent"), "https://agent.example");
});

test("claim and bug links open a pre-filled issue in our repo", () => {
  const c = byId("TC-B");
  const claim = new URL(claimIssueUrl(c));
  assert.equal(claim.origin + claim.pathname, `https://github.com/${REPO}/issues/new`);
  assert.equal(claim.searchParams.get("title"), `[TC-B] Test: ${c.title}`);
  assert.match(claim.searchParams.get("body"), /- \[ \] Evidence strength: none/);
  assert.match(claim.searchParams.get("body"), /Session id/);
  const bug = new URL(bugIssueUrl(c));
  assert.equal(bug.searchParams.get("labels"), "bug");
  assert.match(bug.searchParams.get("title"), /^\[TC-B\] Bug: /);
  assert.match(new URL(trackerUrl()).searchParams.get("q"), /\[TC-/);
});
