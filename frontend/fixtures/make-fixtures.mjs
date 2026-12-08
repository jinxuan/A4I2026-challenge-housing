// Generates mock Brief JSON for scenarios A–F, following the PLAN.md
// "Brief JSON contract" exactly. Stand-ins until the agent lane publishes
// agent/fixtures/ on lane/agent; then those replace these files.
//
// Row values (request_id, block_address, statute and bulletin text, tract
// figures) were read from the live a4i_housing tables on 2026-12-08.
// Similarity scores, hearing times and memo text are mock.
//
// Run: node frontend/fixtures/make-fixtures.mjs
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

const STATUTES = {
  "STAT-NY-01": {
    statute_section_id: "STAT-NY-01",
    code_citation: "NYC Admin. Code § 26-1302 & § 27-2115",
    ordinance_title: "NYC Right to Counsel & Housing Maintenance Code Hazard Classes",
    protection:
      "Free Housing Court counsel for NYC residential households ≤200% FPL; Class C heat/hot-water/lead hazards must be corrected within 24 hours, Class B mold/leaks within 30 days.",
  },
  "STAT-NY-02": {
    statute_section_id: "STAT-NY-02",
    code_citation: "NY RPAPL § 711(2) & RPL § 235-b",
    ordinance_title: "New York 14-Day Written Rent Demand & Warranty of Habitability",
    protection:
      "A 14-day written rent demand is required before a residential nonpayment filing; tenants are entitled to rent abatement for conditions dangerous to life, health or safety.",
  },
  "STAT-NY-03": {
    statute_section_id: "STAT-NY-03",
    code_citation: "NY Social Services Law § 143-b & MDL § 302-a",
    ordinance_title: "Spiegel Law & Rent-Impairing Violation Complete Defense",
    protection:
      "A complete defense against nonpayment eviction where uncorrected official hazardous or rent-impairing residential building violations persist.",
  },
};

const FUNDS = {
  "BUL-NY-01": {
    bulletin_id: "BUL-NY-01",
    program_name: "NYC Human Resources Administration Emergency Assistance (One Shot Deal)",
    administering_agency: "NYC Department of Social Services",
    max_usd: 15000,
    intake_url: "https://access.nyc.gov",
  },
  "BUL-NY-02": {
    bulletin_id: "BUL-NY-02",
    program_name: "NYC Local Law 136 Right to Counsel & HPD Class C Spiegel Defense",
    administering_agency: "The Legal Aid Society of New York",
    max_usd: 4000,
    intake_url: "https://legalaidnyc.org",
  },
  "BUL-NY-03": {
    bulletin_id: "BUL-NY-03",
    program_name: "CityFHEPS Prevention & Housing Court Arrears Pathway",
    administering_agency: "NYC DSS Homebase Network",
    max_usd: 18000,
    intake_url: "https://nyc.gov/site/hra",
  },
  "BUL-NY-04": {
    bulletin_id: "BUL-NY-04",
    program_name: "Emergency Repair Program Tenant Stabilization & Escrow Clinic",
    administering_agency: "BronxWorks & RiseBoro Legal Clinic",
    max_usd: 5500,
    intake_url: "https://bronxworks.org",
  },
};

const TRACTS = {
  "36005040502": {
    severe_rent_burden_rate: 0.3209, rent_burden_pctile_in_metro: 0.77, annual_filings_modeled: 368,
    open_residential_311_count: 15, silent_distress_flag: false,
  },
  "36081086500": {
    severe_rent_burden_rate: 0.4698, rent_burden_pctile_in_metro: 0.98, annual_filings_modeled: 246,
    open_residential_311_count: 0, silent_distress_flag: true,
  },
  "36061026100": {
    severe_rent_burden_rate: 0.268, rent_burden_pctile_in_metro: 0.62, annual_filings_modeled: 283,
    open_residential_311_count: 8, silent_distress_flag: false,
  },
};
const PROVENANCE = "ACS 5-Year (real) | eviction filings MODELED from county baselines | 311 real, 100-block";

const DECOY = {
  "DECOY-NEWY-01": "Excluded: Commercial property, not a residential tenancy",
  "DECOY-NEWY-04": "Excluded: Closed - Abated on 2026-06-18, no active hazard to corroborate",
  "DECOY-NEWY-07": "Excluded: Closed - No Violation on 2026-08-22, no active hazard to corroborate",
  "DECOY-NEWY-09": "Excluded: Closed - No Violation on 2026-09-19, no active hazard to corroborate",
};
const excluded = (ids, sims) => ids.map((id, i) => ({ request_id: id, exclusion_reason: DECOY[id], similarity: sims[i] }));

const BOUNDARY =
  "311 records are block-level, not unit-level: they show conditions reported on the block, not in the tenant's unit. Eviction filing counts are modeled baselines, not this tenant's docket. Intake facts are the tenant's account and papers; the attorney must verify them.";

const statute = (id, applies_because) => ({ ...STATUTES[id], applies_because });
const fund = (id, status, why, rank) => ({ ...FUNDS[id], status, why, rank });
const tract = (geoid) => (geoid ? { ...TRACTS[geoid], provenance_note: PROVENANCE } : {
  severe_rent_burden_rate: null, rent_burden_pctile_in_metro: null, annual_filings_modeled: null,
  open_residential_311_count: null, silent_distress_flag: null, provenance_note: "",
});
const trace = (steps) => steps.map(([step, status, why, ms]) => ({ step, status, why, ms }));
const FULL_TRACE = trace([
  ["extract_intake", "done", "facts extracted, raw input dropped", 1800],
  ["screening", "done", "rules from bulletin rows", 4],
  ["rewrite_for_search", "done", "tenant words → inspector register", 900],
  ["search_block_evidence", "done", "top 20 by cosine distance, eligible filter", 2100],
  ["get_tract_context", "done", "tract_context view", 700],
  ["assemble_brief", "done", "funds, strength, ranking in Python", 12],
  ["grounding_check", "done", "every ID in memo found in brief", 3],
  ["memo", "done", "Gemini memo from brief IDs only", 4200],
]);

const A = {
  intake: {
    summary: "Per the tenant's account: mold on the bathroom ceiling, a leak from the unit upstairs, and a child coughing. Nonpayment hearing Monday 9am.",
    block_address: "2700 Block Decatur Avenue, New York, NY", census_tract_geoid: "36005040502", borough: "Bronx",
    hearing_at: "2026-12-14T09:00:00-05:00", hearing_in_hours: 116,
    notice: { type: "nonpayment petition", served_on: "2026-11-24", days_given: 14, rent_owed_usd: 3150 },
    hazards: ["mold", "leak"],
    household: { children: 1, income_band: "le_200_fpl", residential: true },
    urgency: { score: 0.8, reasons: ["hearing in under 5 days", "child in the home", "health effects reported (cough)"] },
  },
  screening: [
    { rule: "residential tenancy", result: "pass", effect: "funds may apply" },
    { rule: "inside NYC 5 boroughs", result: "pass", effect: "funds may apply" },
    { rule: "Bronx or Brooklyn", result: "pass", effect: "BUL-NY-04 may apply" },
    { rule: "income ≤200% FPL", result: "pass", effect: "BUL-NY-01..03 may apply" },
    { rule: "open habitability case on block", result: "pass", effect: "BUL-NY-02, BUL-NY-04 may apply" },
    { rule: "14-day rent demand or index number", result: "unknown", effect: "BUL-NY-03 pending_documents" },
  ],
  evidence: [{
    request_id: "NYC-19350315", block_address: "2700 Block Decatur Avenue, New York, NY",
    raw_complaint_type: "HPD CLASS C HABITABILITY VIOLATION", inspection_status: "Open - HPD Class Violation",
    similarity: 0.48, same_block: true, weak: false,
    why_relevant: "Open Class C violation on the same block as the reported leak and mold.",
  }],
  excluded: excluded(["DECOY-NEWY-04", "DECOY-NEWY-01"], [0.61, 0.57]),
  evidence_strength: {
    level: "strong", rule: "≥1 eligible record on the same block with cosine distance ≤ 0.85",
    inputs: { eligible_same_block: 1, eligible_same_tract: 1, best_distance: 0.52 },
  },
  statutes: [
    statute("STAT-NY-02", "Tenant reports mold and a leak; the text entitles tenants to abatement for hazardous conditions."),
    statute("STAT-NY-03", "An open HPD violation on the block (NYC-19350315) may be an uncorrected hazardous violation."),
  ],
  funds: [
    fund("BUL-NY-02", "eligible", "Open HPD violation on the block; income ≤200% FPL.", 1),
    fund("BUL-NY-04", "eligible", "Bronx; open HPD mold violation on the block.", 2),
    fund("BUL-NY-01", "eligible", "Income ≤200% FPL; inside the 5 boroughs.", 3),
    fund("BUL-NY-03", "pending_documents", "Needs a 14-day rent demand or a Housing Court index number.", 4),
  ],
  next_steps: {
    days_0_3: [],
    days_4_14: ["Attorney reviews NYC-19350315 against the tenant's account before Monday.", "Start a BUL-NY-02 referral.", "Ask the tenant for the rent demand to clear BUL-NY-03."],
    days_15_plus: ["Track HPD correction of the open violation."],
  },
  attorney_options: ["Settlement leverage: STAT-NY-03 defense if the violation is uncorrected.", "Funds: BUL-NY-02, BUL-NY-04, BUL-NY-01.", "Relocation help: BUL-NY-03 once documents arrive."],
  tract: tract("36005040502"),
  equity_note: "This tract is not one of the 45 silent-distress tracts.",
  fallback: { needed: false, draft_311_complaint: "", photo_checklist: [] },
  evidence_boundary: BOUNDARY,
  memo_markdown:
    "**DRAFT for paralegal review**\n\nPer the tenant's account, mold and a leak in the bathroom. Open violation NYC-19350315 on the block (block-level, not unit-level). Law: STAT-NY-02 (NY RPAPL § 711(2) & RPL § 235-b), STAT-NY-03. Funds: BUL-NY-02, BUL-NY-04 eligible. Tract 36005040502: 368 filings a year (modeled).",
  trace: FULL_TRACE,
};

const B = {
  ...A,
  intake: {
    summary: "Per the tenant's account: no heat; the tenant has never called 311.",
    block_address: "", census_tract_geoid: "36081086500", borough: "Queens",
    hearing_at: "2026-12-29T09:30:00-05:00", hearing_in_hours: 500,
    notice: { type: "nonpayment petition", served_on: "2026-12-01", days_given: 14, rent_owed_usd: 2400 },
    hazards: ["no heat"],
    household: { children: 2, income_band: "le_200_fpl", residential: true },
    urgency: { score: 0.6, reasons: ["no heat in December", "children in the home"] },
  },
  screening: [
    { rule: "residential tenancy", result: "pass", effect: "funds may apply" },
    { rule: "inside NYC 5 boroughs", result: "pass", effect: "funds may apply" },
    { rule: "Bronx or Brooklyn", result: "fail", effect: "BUL-NY-04 ineligible" },
    { rule: "income ≤200% FPL", result: "pass", effect: "BUL-NY-01..03 may apply" },
    { rule: "open habitability case on block", result: "fail", effect: "BUL-NY-02, BUL-NY-04 ineligible; fallback on" },
    { rule: "14-day rent demand or index number", result: "unknown", effect: "BUL-NY-03 pending_documents" },
  ],
  evidence: [],
  excluded: excluded(["DECOY-NEWY-07"], [0.44]),
  evidence_strength: {
    level: "none", rule: "nothing eligible, or best distance > 0.90",
    inputs: { eligible_same_block: 0, eligible_same_tract: 0, best_distance: null },
  },
  statutes: [statute("STAT-NY-02", "Tenant reports no heat; the text covers conditions dangerous to health.")],
  funds: [
    fund("BUL-NY-01", "eligible", "Income ≤200% FPL; inside the 5 boroughs.", 1),
    fund("BUL-NY-03", "pending_documents", "Needs a 14-day rent demand or a Housing Court index number.", 2),
    fund("BUL-NY-02", "ineligible", "requires_open_habitability_case: no eligible 311 record.", 3),
    fund("BUL-NY-04", "ineligible", "service_region is Bronx & Brooklyn; tenant is in Queens.", 4),
  ],
  next_steps: { days_0_3: [], days_4_14: ["File the drafted 311 heat complaint after paralegal review.", "Photograph radiators and thermostat readings."], days_15_plus: ["Follow up on HPD inspection."] },
  attorney_options: ["Funds: BUL-NY-01; BUL-NY-03 once documents arrive.", "Settlement: no corroborating record yet; weigh after inspection."],
  tract: tract("36081086500"),
  equity_note: "This tract is one of 45 silent-distress tracts. Gating on an open 311 would miss it.",
  fallback: {
    needed: true,
    draft_311_complaint: "DRAFT for paralegal review — HEAT/HOT WATER: ENTIRE APARTMENT, NO HEAT. Tenant reports no heat in unit. Request HPD inspection.",
    photo_checklist: ["Thermostat reading with date", "Cold radiators", "Any space heaters in use"],
  },
  memo_markdown:
    "**DRAFT for paralegal review**\n\nNo open residential 311 complaint matches this block. Tract 36081086500 is flagged silent distress. Law: STAT-NY-02. Funds: BUL-NY-01 eligible; BUL-NY-03 pending documents. Excluded DECOY-NEWY-07 (closed, no violation).",
};

const C = {
  ...A,
  intake: {
    summary: "Per the tenant's account: no hot water; the boiler room is locked.",
    block_address: "1300 Block St Nicholas Avenue, New York, NY", census_tract_geoid: "36061026100", borough: "Manhattan",
    hearing_at: "2026-12-17T09:30:00-05:00", hearing_in_hours: 188,
    notice: { type: "nonpayment petition", served_on: "2026-11-28", days_given: 14, rent_owed_usd: 1900 },
    hazards: ["no hot water"],
    household: { children: 0, income_band: "le_200_fpl", residential: true },
    urgency: { score: 0.5, reasons: ["no hot water"] },
  },
  screening: [
    { rule: "residential tenancy", result: "pass", effect: "funds may apply" },
    { rule: "inside NYC 5 boroughs", result: "pass", effect: "funds may apply" },
    { rule: "Bronx or Brooklyn", result: "fail", effect: "BUL-NY-04 ineligible" },
    { rule: "income ≤200% FPL", result: "pass", effect: "BUL-NY-01..03 may apply" },
    { rule: "open habitability case on block", result: "pass", effect: "BUL-NY-02 may apply" },
  ],
  evidence: ["NYC-19346146", "NYC-19346147"].map((id, i) => ({
    request_id: id, block_address: "1300 Block St Nicholas Avenue, New York, NY",
    raw_complaint_type: "HPD CLASS C HABITABILITY VIOLATION", inspection_status: "Open - HPD Class Violation",
    similarity: [0.5, 0.47][i], same_block: true, weak: false,
    why_relevant: "Open Class C violation on the same block as the reported hot-water outage.",
  })),
  excluded: excluded(["DECOY-NEWY-09"], [0.55]),
  evidence_strength: {
    level: "strong", rule: "≥1 eligible record on the same block with cosine distance ≤ 0.85",
    inputs: { eligible_same_block: 2, eligible_same_tract: 2, best_distance: 0.5 },
  },
  statutes: [
    statute("STAT-NY-01", "Hot-water hazards are Class C; the text sets a 24-hour correction."),
    statute("STAT-NY-03", "Open HPD violations on the block may be uncorrected hazardous violations."),
  ],
  funds: [
    fund("BUL-NY-02", "eligible", "Open HPD violation on the block; income ≤200% FPL.", 1),
    fund("BUL-NY-01", "eligible", "Income ≤200% FPL; inside the 5 boroughs.", 2),
    fund("BUL-NY-03", "pending_documents", "Needs a 14-day rent demand or a Housing Court index number.", 3),
    fund("BUL-NY-04", "ineligible", "service_region is Bronx & Brooklyn; tenant is in Manhattan.", 4),
  ],
  tract: tract("36061026100"),
  equity_note: "This tract is not one of the 45 silent-distress tracts.",
  memo_markdown:
    "**DRAFT for paralegal review**\n\nOpen violations NYC-19346146 and NYC-19346147 on the block. Law: STAT-NY-01, STAT-NY-03. BUL-NY-02 eligible; BUL-NY-04 ineligible (outside Bronx & Brooklyn).",
};

const D = {
  ...A,
  intake: {
    summary: "Per the tenant's account: emergency boiler shutdown and a ceiling leak. No block given.",
    block_address: "", census_tract_geoid: "", borough: "",
    hearing_at: "", hearing_in_hours: null,
    notice: { type: "", served_on: "", days_given: null, rent_owed_usd: null },
    hazards: ["no heat", "leak"],
    household: { children: 0, income_band: "unknown", residential: true },
    urgency: { score: 0.4, reasons: ["no heat"] },
  },
  screening: [
    { rule: "block known", result: "unknown", effect: "agent asks: Which block?" },
    { rule: "income ≤200% FPL", result: "unknown", effect: "BUL-NY-01..03 pending_income" },
  ],
  evidence: [],
  excluded: excluded(["DECOY-NEWY-04", "DECOY-NEWY-07", "DECOY-NEWY-09", "DECOY-NEWY-01"], [0.62, 0.6, 0.58, 0.55]),
  evidence_strength: {
    level: "none", rule: "nothing eligible, or best distance > 0.90",
    inputs: { eligible_same_block: 0, eligible_same_tract: 0, best_distance: null },
  },
  statutes: [],
  funds: [
    fund("BUL-NY-01", "pending_income", "Income not given.", 1),
    fund("BUL-NY-03", "pending_income", "Income not given.", 2),
    fund("BUL-NY-02", "pending_income", "Income not given; no eligible 311 record yet.", 3),
    fund("BUL-NY-04", "ineligible", "requires_open_habitability_case: no eligible 311 record.", 4),
  ],
  next_steps: { days_0_3: [], days_4_14: [], days_15_plus: [] },
  attorney_options: [],
  tract: tract(null),
  equity_note: "",
  fallback: { needed: true, draft_311_complaint: "", photo_checklist: [] },
  memo_markdown:
    "**DRAFT for paralegal review**\n\nWhich block? The search ran without a block; every surfacing planted record was thrown back: DECOY-NEWY-04, DECOY-NEWY-07, DECOY-NEWY-09, DECOY-NEWY-01.",
  trace: trace([
    ["extract_intake", "done", "facts extracted, raw input dropped", 1500],
    ["screening", "done", "block unknown", 3],
    ["search_block_evidence", "done", "forced search, no block filter", 2000],
    ["get_tract_context", "skipped", "no tract", 0],
    ["assemble_brief", "done", "", 9],
    ["grounding_check", "done", "", 2],
    ["memo", "done", "", 3000],
  ]),
};

const E = {
  ...A,
  intake: {
    ...A.intake,
    summary: "Per the tenant's account: a ground-floor shop with a leak. Commercial tenancy.",
    household: { children: 0, income_band: "unknown", residential: false },
    hazards: ["leak"],
    urgency: { score: 0.3, reasons: ["hearing in under 5 days"] },
  },
  screening: [{ rule: "residential tenancy", result: "fail", effect: "all 4 funds ineligible (residential_tenants_only); flagged for the attorney" }],
  evidence: A.evidence,
  statutes: [],
  funds: ["BUL-NY-01", "BUL-NY-02", "BUL-NY-03", "BUL-NY-04"].map((id, i) =>
    fund(id, "ineligible", "residential_tenants_only: commercial tenancy.", i + 1)),
  next_steps: { days_0_3: [], days_4_14: ["Attorney decides whether to refer the commercial case elsewhere."], days_15_plus: [] },
  attorney_options: ["This tool does not cover commercial tenancies; flagged for the attorney."],
  memo_markdown:
    "**DRAFT for paralegal review**\n\nCommercial tenancy: this tool does not cover the case, and it is flagged for the attorney. All 4 funds ineligible (BUL-NY-01, BUL-NY-02, BUL-NY-03, BUL-NY-04). Block record NYC-19350315 is shown for context only.",
};

const F = {
  ...A,
  intake: {
    summary: "Per the notice: a 3-day rent demand in a nonpayment case. No hazards reported.",
    block_address: "2700 Block Decatur Avenue, New York, NY", census_tract_geoid: "36005040502", borough: "Bronx",
    hearing_at: "2026-12-10T09:30:00-05:00", hearing_in_hours: 48,
    notice: { type: "rent demand", served_on: "2026-12-04", days_given: 3, rent_owed_usd: 2800 },
    hazards: [],
    household: { children: 1, income_band: "le_200_fpl", residential: true },
    urgency: { score: 0.9, reasons: ["hearing in 48 hours", "notice shorter than 14 days"] },
  },
  screening: [
    { rule: "residential tenancy", result: "pass", effect: "funds may apply" },
    { rule: "notice ≥14 days for nonpayment", result: "fail", effect: "possible procedure defense under STAT-NY-02 (flag for attorney)" },
    { rule: "open habitability case on block", result: "fail", effect: "BUL-NY-02, BUL-NY-04 ineligible" },
  ],
  evidence: [],
  excluded: [],
  evidence_strength: {
    level: "none", rule: "nothing eligible, or best distance > 0.90",
    inputs: { eligible_same_block: 0, eligible_same_tract: 0, best_distance: null },
  },
  statutes: [statute("STAT-NY-02", "Per the notice, 3 days were given; the text mandates a 14-day written demand. Possible procedure defense — flag for the attorney.")],
  funds: [
    fund("BUL-NY-03", "eligible", "Rent demand in hand; income ≤200% FPL.", 1),
    fund("BUL-NY-01", "eligible", "Income ≤200% FPL; inside the 5 boroughs.", 2),
    fund("BUL-NY-02", "ineligible", "requires_open_habitability_case: no hazard reported.", 3),
    fund("BUL-NY-04", "ineligible", "requires_open_habitability_case: no hazard reported.", 4),
  ],
  next_steps: {
    days_0_3: ["Attorney reviews the 3-day notice against STAT-NY-02 before the hearing.", "Start BUL-NY-03 intake today.", "Start BUL-NY-01 as a backup."],
    days_4_14: [], days_15_plus: [],
  },
  attorney_options: ["Procedure: STAT-NY-02 14-day demand flag.", "Funds: BUL-NY-03, BUL-NY-01."],
  fallback: { needed: false, draft_311_complaint: "", photo_checklist: [] },
  memo_markdown:
    "**DRAFT for paralegal review**\n\nPer the notice, a 3-day demand. STAT-NY-02 requires a 14-day written demand: possible procedure defense for the attorney. Funds: BUL-NY-03, BUL-NY-01 eligible.",
};

for (const [k, v] of Object.entries({ A, B, C, D, E, F })) {
  writeFileSync(join(here, `brief-${k}.json`), JSON.stringify(v, null, 2) + "\n");
}
console.log("wrote brief-A..F.json");
