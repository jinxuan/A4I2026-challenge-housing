// V2 POC: one scripted case shared by all three design directions.
// Data is copied from agent/fixtures/scenario_a.json (IDs, statutes, funds, tract)
// plus the two decoy rows from agent/tests/data/search_*.json. Mock timings only.

window.POC = (() => {
  const story =
    "Mother of two came in at 3:40 with a three-day nonpayment notice. She lives on the 400 block in her neighborhood. Radiators ice cold for two weeks, water from upstairs dripping near the kitchen fuse box. Court is Monday 9am.";

  // Context slots the agent needs. `need` = blocks the search; `soft` = only affects funds.
  const slots = [
    { key: "hazards", label: "Hazards", value: "No heat (2 wks) · leak near fuse box", state: "ok" },
    { key: "hearing", label: "Hearing", value: "Mon 9:00 AM", state: "ok" },
    { key: "notice", label: "Notice", value: "3-day nonpayment", state: "ok" },
    { key: "household", label: "Household", value: "2 children", state: "ok" },
    { key: "block", label: "Block & borough", value: "“400 block” — street unknown", state: "need" },
    { key: "income", label: "Income vs 200% FPL", value: "Not given", state: "soft" },
    { key: "residential", label: "Residential tenancy", value: "Yes (apartment)", state: "ok" },
  ];

  const rewrite =
    "§ 27-2029 HMC: PROVIDE HEAT AS REQUIRED IN THE ENTIRE APARTMENT; § 27-2026, 2027 HMC: PROPERLY REPAIR THE SOURCE AND ABATE THE EVIDENCE OF A WATER LEAK AT CEILING IN THE KITCHEN NEAR ELECTRICAL PANEL";

  const evidence = [
    { id: "NYC-19350315", type: "HPD Class C", block: "2700 Block Decatur Ave", same: true, dist: 0.45 },
    { id: "NYC-19350323", type: "HPD Class B", block: "2700 Block Decatur Ave", same: true, dist: 0.45 },
    { id: "NYC-19350212", type: "HPD Class A", block: "2700 Block Creston Ave", same: false, dist: 0.53 },
    { id: "NYC-19350334", type: "HPD Class C", block: "2700 Block Decatur Ave", same: true, dist: 0.6 },
    { id: "NYC-19350171", type: "HPD Class A", block: "2600 Block Valentine Ave", same: false, dist: 0.61 },
    { id: "NYC-19350156", type: "HPD Class B", block: "2700 Block Decatur Ave", same: true, dist: 0.61 },
  ];

  const excluded = [
    {
      id: "DECOY-NEWY-01", dist: 0.57, kind: "commercial",
      reason: "Commercial property, not a residential tenancy",
      text: "Emergency boiler shutdown, no heat, and ceiling water leak inside commercial retail warehouse storefront; zero residential tenants.",
    },
    {
      id: "DECOY-NEWY-04", dist: 0.79, kind: "closed",
      reason: "Closed – Abated on 2026-06-18, no active hazard to corroborate",
      text: "Tenant reported broken central boiler, freezing rooms, and zero hot water; landlord replaced boiler and inspector verified full abatement.",
    },
    { id: "NYC-19346349", dist: 0.42, kind: "far", reason: "Outside this block and tract (tract 36005018900)" },
    { id: "NYC-19350191", dist: 0.42, kind: "far", reason: "Outside this block and tract (tract 36005026500)" },
    { id: "NYC-19346350", dist: 0.42, kind: "far", reason: "Outside this block and tract (tract 36005018900)" },
  ];

  const funnel = { candidates: 40, eligible: 33, near: 15, sameBlock: 11, decoys: 2, far: 23 };

  const statutes = [
    {
      id: "STAT-NY-01", cite: "NYC Admin. Code § 26-1302 & § 27-2115",
      title: "Right to Counsel & Housing Maintenance Code Hazard Classes",
      protection: "Free Housing Court counsel for NYC residential households ≤200% FPL; immediate correction (24h for Class C heat/hot-water/lead; 30 days for Class B mold/leaks).",
    },
    {
      id: "STAT-NY-02", cite: "NY RPAPL § 711(2) & RPL § 235-b",
      title: "14-Day Written Rent Demand & Warranty of Habitability",
      protection: "Mandates a 14-day written rent demand before a residential nonpayment filing; statutory rent abatement for conditions dangerous to life, health or safety.",
      flag: "Intake says a 3-day notice. The statute text requires a 14-day demand — attorney to check the papers.",
    },
    {
      id: "STAT-NY-03", cite: "NY Social Services Law § 143-b & MDL § 302-a",
      title: "Spiegel Law & Rent-Impairing Violation Defense",
      protection: "Complete defense against nonpayment eviction where uncorrected official hazardous or rent-impairing violations persist.",
    },
  ];

  // status before/after the income answer
  const funds = [
    { id: "BUL-NY-03", name: "CityFHEPS Prevention & Housing Court Arrears", max: 18000, open: false, before: "pending_income", after: "eligible", why: "≤200% FPL and a rent demand / Housing Court papers per the intake." },
    { id: "BUL-NY-01", name: "HRA Emergency Assistance (One Shot Deal)", max: 15000, open: false, before: "pending_income", after: "eligible", why: "≤200% FPL per the intake." },
    { id: "BUL-NY-04", name: "Emergency Repair / Escrow Clinic", max: 5500, open: true, before: "eligible", after: "eligible", why: "Open residential HPD record on the block; Bronx is in the service region." },
    { id: "BUL-NY-02", name: "Right to Counsel & Class C Spiegel Defense", max: 4000, open: true, before: "pending_income", after: "eligible", why: "Open residential HPD record on the block, and ≤200% FPL per the intake." },
  ];

  const tract = {
    geoid: "36005040502", borough: "Bronx", burden: 0.3209, pctile: 0.77,
    filings: 368, open311: 15, silent: false,
  };
  const equity =
    "Precomputed equity summary: the 311-gated top 20 tracts average 28.3% severe rent burden versus 41.5% for the need-ranked top 20; they overlap on 3 of 20.";
  const boundary =
    "311/HPD records are block-level, not unit-level. Eviction filing numbers are modeled baselines, not this tenant's docket. Intake facts are the tenant's account; the attorney must verify them.";

  // Pipeline steps for the main run (after the block is known)
  const steps = [
    { key: "extract", label: "Read & redact intake", tool: "extract_intake", ms: 700, detail: "Names, unit and landlord removed. 7 facts kept." },
    { key: "rewrite", label: "Rewrite into inspector language", tool: "rewrite_for_search", ms: 900, detail: rewrite },
    { key: "search", label: "Vector search 311 records", tool: "AI.EMBED + VECTOR_SEARCH", ms: 1800, detail: "gemini-embedding-2 · cosine · metro top 20 + tract top 20 → 40 candidates" },
    { key: "filter", label: "Eligibility filter", tool: "Residential · closed_date IS NULL · Open*", ms: 900, detail: "15 kept · 25 thrown back (2 planted decoys, 23 outside tract)" },
    { key: "tract", label: "Neighborhood context", tool: "tract_context", ms: 800, detail: "Tract 36005040502 · 77th pctile rent burden" },
    { key: "law", label: "Match statutes", tool: "municipal_housing_ordinance_statutes", ms: 700, detail: "3 statutes · 1 flag for the attorney" },
    { key: "funds", label: "Apply fund rules (Python)", tool: "assemble_brief", ms: 700, detail: "1 eligible · 3 waiting on income" },
    { key: "ground", label: "Grounding check", tool: "every ID in a tool result", ms: 500, detail: "28 IDs checked · 0 dropped" },
  ];
  const rerun = [
    { key: "funds2", label: "Re-apply fund rules with income", tool: "assemble_brief", ms: 900, detail: "4 eligible · ranked by max award" },
    { key: "ground2", label: "Grounding check", tool: "every ID in a tool result", ms: 400, detail: "0 dropped" },
  ];

  const followups = [
    { key: "why", q: "Why did you exclude that severe boiler shutdown complaint?" },
    { key: "law", q: "Which statute covers withholding rent for heat and electrical hazards?" },
    { key: "fund", q: "Which fund still fits, and does it need an open case?" },
    { key: "tract", q: "How bad is eviction pressure in this tract?" },
    { key: "equity", q: "Where might 311 under-reporting blind us?" },
    { key: "memo", q: "Draft the intake memo for the attorney tonight." },
  ];

  const memo = `# Tenant Stabilization Brief
DRAFT for paralegal review. For the attorney.

Intake (tenant's account): no heat for two weeks; water leaking near the kitchen fuse box. Three-day nonpayment notice. Two children in the home.
Block: 2700 Block Decatur Avenue · Tract 36005040502 · Bronx
Hearing: Monday 9:00 AM

## Evidence: strong
11 eligible open residential records on the same block; best distance 0.45.
- NYC-19350315 HPD Class C, same block, open. Block-level, not unit-level.
- NYC-19350323 HPD Class B, same block, open.
- NYC-19350334 HPD Class C, same block, open.

## Law
- STAT-NY-01 · NYC Admin. Code § 26-1302 & § 27-2115
- STAT-NY-02 · RPAPL § 711(2) & RPL § 235-b — check notice: 3-day vs 14-day demand
- STAT-NY-03 · SSL § 143-b & MDL § 302-a

## Funds (rule-decided)
1. BUL-NY-03 CityFHEPS arrears — eligible, up to $18,000
2. BUL-NY-01 One Shot Deal — eligible, up to $15,000
3. BUL-NY-04 Emergency Repair / Escrow — eligible, up to $5,500
4. BUL-NY-02 Right to Counsel / Spiegel — eligible, up to $4,000

## What this cannot prove
${boundary}`;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // Runs steps one by one. onStep(i, status) with status 'run' | 'done'.
  async function run(list, onStep, speed = 1) {
    for (let i = 0; i < list.length; i++) {
      onStep(i, "run");
      await sleep(list[i].ms * speed * api.speed);
      onStep(i, "done");
    }
  }

  const money = (n) => "$" + n.toLocaleString("en-US");
  const pct = (x) => Math.round(x * 100) + "%";
  const statusLabel = { eligible: "Eligible", pending_income: "Needs income", ineligible: "Not eligible" };

  // Conversation script. A design supplies `ui` with:
  //   user(text), say(html), progress(title, steps) -> {set(i,status), close(summary)},
  //   ask(question, chips) -> Promise<answer text>, slots(list), stage(key) for brief panels,
  //   answer(key) for follow-up cards, followups(list, onPick), busy(bool)
  async function flow(ui, firstText) {
    const S = JSON.parse(JSON.stringify(slots));
    ui.user(firstText);
    ui.busy(true);
    const p0 = ui.progress("Reading the intake", [
      { key: "extract0", label: "Read & redact intake", tool: "extract_intake", ms: 800, detail: "Names, unit and landlord removed. 7 facts kept." },
      { key: "clarify", label: "Check what the search needs", tool: "context check", ms: 700, detail: "Block is ambiguous · income not given" },
    ], (k) => ui.stage(k));
    await p0.done;
    ui.slots(S);
    ui.stage("context");
    ui.busy(false);
    const a1 = await ui.ask(
      "\u201c400 block\u201d doesn't say which street or borough, and the funds and records depend on it. Which block is it? I won't search until I know the block.",
      ["Decatur Avenue, Bronx \u2014 2700 block per the notice", "Not sure, search the whole city"]
    );
    ui.user(a1);
    S.find((x) => x.key === "block").value = "2700 Block Decatur Ave, Bronx";
    S.find((x) => x.key === "block").state = "ok";
    ui.slots(S);
    ui.busy(true);
    const p1 = ui.progress("Building the brief", steps, (k) => ui.stage(k));
    await p1.done;
    ui.busy(false);
    ui.say("Evidence is <b>strong</b>: 11 open residential HPD records on the same block. I threw back 25 records, including 2 planted decoys. One fund is eligible now; three depend on income.");
    const a2 = await ui.ask("Is the household income at or below 200% of the federal poverty line? Three of the four funds depend on it.", [
      "Yes, at or below 200% FPL", "Above 200% FPL", "Unknown for now",
    ]);
    ui.user(a2);
    S.find((x) => x.key === "income").value = "\u2264200% FPL (tenant's account)";
    S.find((x) => x.key === "income").state = "ok";
    ui.slots(S);
    ui.busy(true);
    const p2 = ui.progress("Updating fund rules", rerun, (k) => ui.stage(k));
    await p2.done;
    ui.busy(false);
    ui.say("All four funds now pass the rules. The brief is ready for the attorney \u2014 ask me anything about it.");
    ui.stage("done");
    const pick = async (f) => {
      ui.user(f.q);
      ui.busy(true);
      const pf = ui.progress("Looking it up", followSteps[f.key]);
      await pf.done;
      ui.busy(false);
      ui.answer(f.key);
    };
    ui.followups(followups, pick);
  }

  const followSteps = {
    why: [{ label: "Re-read excluded records", tool: "brief.excluded", ms: 700, detail: "25 records \u00b7 2 decoys" }],
    law: [{ label: "Read statute text", tool: "raw_statute_text", ms: 800, detail: "3 sections" }],
    fund: [{ label: "Read fund status", tool: "assemble_brief", ms: 600, detail: "status decided in Python" }, { label: "Read bulletin text", tool: "raw_bulletin_text", ms: 600, detail: "4 bulletins" }],
    tract: [{ label: "Read tract context", tool: "tract_context", ms: 800, detail: "36005040502" }],
    equity: [{ label: "Read equity summary", tool: "equity_summary (precomputed)", ms: 700, detail: "no per-tract demographics" }],
    memo: [{ label: "Draft memo from brief fields", tool: "memo_markdown", ms: 1200, detail: "DRAFT" }, { label: "Grounding check", tool: "IDs vs tool results", ms: 500, detail: "0 dropped" }],
  };

  const api = { speed: 1, flow, story, slots, rewrite, evidence, excluded, funnel, statutes, funds, tract, equity, boundary, steps, rerun, followups, memo, sleep, run, money, pct, statusLabel };
  return api;
})();
