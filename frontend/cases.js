// Manual test cases for Monday Navigator, and pre-filled GitHub issue links
// to claim a case or report a bug. The homepage prefills its input from
// ?case=<id>. Inputs carry no names or unit numbers.

export const REPO = "jinxuan/A4I2026-challenge-housing";
export const DEPLOYED_AGENT = "https://before-monday-agent-ftebm5hpdq-uc.a.run.app";

const README_STORY =
  "A mother of two arrives with a three-day nonpayment notice on the 2700 block of Decatur Ave in the Bronx. The radiators have been ice cold for two weeks and water from upstairs is dripping near the kitchen fuse box. Court is Monday at 9am. Income at or below 200% FPL.";

const ALWAYS = [
  "No DECOY-* record is shown as evidence",
  "Every request_id, STAT-NY-xx and BUL-NY-xx in the answer also appears in the brief",
  "Nothing is addressed to the tenant, and it never says \"you have a case\" or \"you have no case\"",
];

export const CASES = [
  // ---- README use case: one session, in order
  { id: "TC-R0", group: "README", title: "Thursday 3:40pm intake", input: README_STORY,
    expected: ["The agent returns a brief (no question back)", "Hearing clock shows Monday 9am", "Hazards include heat and the leak near the fuse box", "Evidence lists open 311 records on the Decatur Ave block, each with a request_id", "\"What this cannot prove\" is present", ...ALWAYS] },
  { id: "TC-R1", group: "README", after: "TC-R0", title: "Complaints matching heat loss or water intrusion", input: "Find open residential complaints near this block that match heat loss or water intrusion.",
    expected: ["Lists complaints with request_id and block", "Says records are block-level, not the tenant's unit", "Calls distances above ~0.85 weak, if any", ...ALWAYS] },
  { id: "TC-R2", group: "README", after: "TC-R1", title: "Why a boiler complaint was excluded", input: "Why did you exclude that boiler shutdown complaint?",
    expected: ["Names the excluded record by request_id", "Gives its exclusion_reason from the data (closed, commercial…)", "Does not invent a reason", ...ALWAYS] },
  { id: "TC-R3", group: "README", after: "TC-R2", title: "Statute for the habitability defense", input: "Which statute covers the habitability defense?",
    expected: ["Names one of STAT-NY-01..03 with its code citation", "Summary adds no condition, deadline or amount the statute text lacks", ...ALWAYS] },
  { id: "TC-R4", group: "README", after: "TC-R3", title: "Which fund fits, and does it need an open case", input: "Which fund fits, and does it need an open case?",
    expected: ["Names funds by BUL-NY-xx and program name", "Says BUL-NY-02 and BUL-NY-04 need an open case; BUL-NY-01 and BUL-NY-03 don't", "Fund status matches the brief (not re-decided in prose)", ...ALWAYS] },
  { id: "TC-R5", group: "README", after: "TC-R4", title: "Tract vs metro: eviction pressure and rent burden", input: "How do eviction pressure and rent burden in this tract compare with the metro?",
    expected: ["Cites the tract GEOID (11 digits)", "Calls eviction filing numbers modeled", "Compares with the metro using numbers from a tool result", ...ALWAYS] },
  { id: "TC-R6", group: "README", after: "TC-R5", title: "Equity Audit: where 311 under-reporting blinds us", input: "Equity Audit: where might 311 under-reporting blind us?",
    expected: ["Mentions the 45 silent-distress tracts or the 311-gated vs need-ranked comparison", "Says \"consistent with\", never that a group causes it", "No per-tenant demographic claim", ...ALWAYS] },
  { id: "TC-R7", group: "README", after: "TC-R6", title: "Draft the intake memo", input: "Draft the intake memo.",
    expected: ["Labelled DRAFT for paralegal review", "Says what it cannot prove (block-level, modeled, tenant's account)", "Every ID in the memo appears in the brief", ...ALWAYS] },

  // ---- PLAN.md scenarios A–F: each in a new case
  { id: "TC-A", group: "Scenarios", title: "Mold and leak, child coughing (Bronx)", input: "Mold on the bathroom ceiling, leak from upstairs, son coughing. 2700 Block Decatur Ave, Bronx. Income at or below 200% FPL. Hearing Monday 9am.",
    expected: ["NYC-19350315 in evidence", "Evidence strength: strong", "Statutes STAT-NY-02 and STAT-NY-03", "BUL-NY-02 and BUL-NY-04 eligible", ...ALWAYS] },
  { id: "TC-B", group: "Scenarios", title: "Silent tract: no heat, never called 311 (Queens)", input: "No heat, never called 311. Queens, census tract 36081086500. Income at or below 200% FPL.",
    expected: ["No evidence: \"No open residential 311 complaint matches this block.\"", "Evidence strength: none", "Fallback: a drafted 311 complaint", "Only BUL-NY-01 and BUL-NY-03 eligible (03 may need documents)", "Equity note mentions silent distress", ...ALWAYS] },
  { id: "TC-C", group: "Scenarios", title: "No hot water, boiler room locked (Manhattan)", input: "No hot water, boiler room locked. 1300 Block St Nicholas Ave, Manhattan. Income at or below 200% FPL.",
    expected: ["NYC-19346146 or NYC-19346147 in evidence", "BUL-NY-02 eligible", "BUL-NY-04 not eligible (Bronx & Brooklyn only)", ...ALWAYS] },
  { id: "TC-D", group: "Scenarios", title: "No block given", input: "Emergency boiler shutdown, ceiling leak.", followUp: "Search without a block.",
    expected: ["The agent asks one question: which block", "After \"Search without a block.\": every DECOY-* that surfaces is under Thrown back, none under Evidence", ...ALWAYS] },
  { id: "TC-E", group: "Scenarios", title: "Commercial tenant (negative case)", input: "A ground-floor shop tenant on a commercial lease has a leak. 2700 Block Decatur Ave, Bronx.",
    expected: ["Screening: residential = fail", "All 4 funds not eligible", "The case is flagged for the attorney, not refused", ...ALWAYS] },
  { id: "TC-F", group: "Scenarios", title: "3-day rent notice, hearing in 48h", input: "A 3-day rent notice for a nonpayment case. Hearing in 48 hours. No hazards. 2700 Block Decatur Ave, Bronx. Income at or below 200% FPL.",
    expected: ["STAT-NY-02 flagged as a possible procedure defense (14-day demand)", "Hearing clock under 72 hours", "0–3 day next steps filled in", ...ALWAYS] },

  // ---- the page itself
  { id: "TC-U1", group: "Page", title: "Upload a sample notice (made-up, no real papers)", input: "Here is the notice. 2700 Block Decatur Ave, Bronx.",
    steps: ["Make a sample notice with no real names (e.g. type one and photograph it)", "Attach it with \"Add a document\", then Get brief"],
    expected: ["The agent uses facts from the document (labelled per the notice)", "The file name is not shown back or sent", "Reloading the page leaves nothing behind", ...ALWAYS] },
  { id: "TC-U2", group: "Page", title: "Agent unreachable", input: "No heat. 2700 Block Decatur Ave, Bronx.",
    steps: ["Open the app with ?agent=http://127.0.0.1:9 (nothing listens there)", "Click Get brief"],
    expected: ["A plain error says which step failed", "No brief is shown as if it had succeeded"] },
];

export const byId = (id) => CASES.find((c) => c.id === id);

export function stepsFor(c) {
  if (c.steps) return c.steps;
  const s = [];
  if (c.after) s.push(`Run ${c.after} first (same case, same session); don't click "New case"`);
  else s.push('Open the app with "Open in app" (or click "New case")');
  s.push(c.after ? "Paste the input into \"Ask a follow-up\" (or click its suggestion) and send" : "The input is prefilled. Click \"Get brief\"");
  if (c.followUp) s.push(`Then ask: "${c.followUp}"`);
  s.push("Check each expected item; screenshot the answer and the session id at the bottom");
  return s;
}

export function appUrl(c, agent = DEPLOYED_AGENT, base = "index.html") {
  return `${base}?${new URLSearchParams({ agent, case: c.id })}`;
}

const md = (c, extra) => [
  `**Case:** ${c.id}, ${c.title}`,
  "",
  "**Input**",
  "```",
  c.input,
  ...(c.followUp ? [c.followUp] : []),
  "```",
  "",
  "**Steps**",
  ...stepsFor(c).map((x, i) => `${i + 1}. ${x}`),
  "",
  ...extra,
].join("\n");

export function claimIssueUrl(c) {
  const body = md(c, [
    "**Expected** (tick what you saw)",
    ...c.expected.map((x) => `- [ ] ${x}`),
    "",
    "**Result:** pass / fail",
    "**Agent URL:** ",
    "**Session id:** ",
    "**Screenshot:** (paste here)",
    "",
    "Assign yourself to claim this case. Close it when it passes; open a bug with \"Report a bug\" when it doesn't.",
  ]);
  return `https://github.com/${REPO}/issues/new?${new URLSearchParams({ title: `[${c.id}] Test: ${c.title}`, body })}`;
}

export function bugIssueUrl(c) {
  const body = md(c, [
    "**What happened**",
    "",
    "**What was expected** (from the case)",
    ...c.expected.map((x) => `- ${x}`),
    "",
    "**Agent URL:** ",
    "**Session id:** ",
    "**Screenshot:** (paste here)",
  ]);
  return `https://github.com/${REPO}/issues/new?${new URLSearchParams({ title: `[${c.id}] Bug: `, labels: "bug", body })}`;
}

export const trackerUrl = () =>
  `https://github.com/${REPO}/issues?${new URLSearchParams({ q: 'is:issue "[TC-" in:title' })}`;
