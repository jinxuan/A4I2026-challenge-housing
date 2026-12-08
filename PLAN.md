# PLAN: Monday Navigator (NYC)

This file is what we build today, in what order, and by when. `CLAUDE.md` holds the rules that are always true: project facts, data gotchas, invariants, fund rules and the agent's anti-hallucination rules. `README.md` holds the challenge rules and scoring.

The plan covers the whole build: data, agent, front end and story. Each lane works from its own section, and all lanes share the Brief contract.

## Goal
Win the challenge by shipping one thing that works end to end: a deployed ADK agent that a legal-aid paralegal uses to turn a family's story and papers into a **Tenant Stabilization Brief** that an attorney can review tonight and use in court on Monday.

We are judged on: Impact 30 · Technical execution 30 · Rigor 25 · Craft 15 · Bonus +10. Every section below points at one of these. When you must choose, pick the option that scores.

## Track, metro, user
- **Track:** ⚖️ Today at intake. **Metro:** New York (168 tracts).
- **User:** the paralegal, not the tenant. The paralegal drives the screen, and the tenant never touches it. Legal judgment stays with the attorney. AI advising tenants directly risks unauthorized practice of law, so the agent never tells anyone "you have a case" or "you have no case".
- **Why it matters:** families lose by default in five-minute hallway settlements because nobody connected the city's building file to the court docket before Monday. We compress the hours between intake and an attorney-ready file.
- **In one line:** a spoken story and a stack of papers in, an attorney-ready brief out, in under a minute.

## The flow
1. **Intake.** A family arrives with a hearing date. The paralegal gives the agent any of the following:
   - typed notes
   - the story recorded in the room and transcribed (speech to text)
   - an uploaded **notice, lease, petition or rent demand** (photo or PDF)
2. **Extract.** The agent pulls facts out of all inputs: block, hearing date, notice type and the date it was served, rent owed, hazards, household size, income band, and **urgency** (hours to the hearing, children in the home, health effects).
3. **Screen.** The agent checks whether the household can be served (see Screening). If a fact is missing, it asks one follow-up question at a time: for example, "Which block?" or "Is income at or below 200% FPL?"
4. **Work.** Order: rewrite intake → **evidence ‖ law** → **funds** (funds wait for evidence, because 2 of the 4 funds need an open case). The left panel shows each step as it finishes.
5. **Brief.** The brief fills in live. The attorney gets it tonight.

Uploaded files and audio follow the privacy invariant in `CLAUDE.md`.

## Screening and negative cases
The agent never refuses a family. It puts every limit in the brief so the attorney can see it. Funds are decided in Python from the bulletin rows (see the fund rules in `CLAUDE.md`):

| Condition | Effect |
|---|---|
| Commercial tenant, or not a residential tenancy | All 4 funds `ineligible` (`residential_tenants_only`). The brief says this tool does not cover the case and flags it for the attorney. |
| Address outside NYC's 5 boroughs | All funds `ineligible` (out of `service_region`). |
| Not in the Bronx or Brooklyn | `BUL-NY-04` `ineligible`: its `service_region` is "Bronx & Brooklyn". |
| Income above 200% FPL | `BUL-NY-01..03` `ineligible`. `BUL-NY-04` names no income limit. |
| Income unknown | `pending_income` on income-limited funds. Never guess. |
| No eligible 311 evidence | `BUL-NY-02`, `BUL-NY-04` `ineligible` (`requires_open_habitability_case`). Fallback turns on. |
| No 14-day rent demand and no Housing Court index number | `BUL-NY-03` `pending_documents`. |
| Notice shorter than 14 days for a nonpayment case | Flag a possible procedure defense under `STAT-NY-02`. It is a flag for the attorney, not a conclusion. |
| Weak case: no evidence and no procedure defect | The brief still lists options for the attorney: arrears funds, CityFHEPS relocation help, settlement. It never says "no case". |

## The brief (Tenant Stabilization Brief)
This covers every item the README requires, plus the items that score extra.

- **Intake:** summary, block, tract, hearing clock, hazards, urgency, notice facts.
- **Evidence:** eligible 311 records on the block or tract, each with `request_id`, `block_address`, `raw_complaint_type`, `inspection_status`, similarity, and why it is relevant.
- **Excluded ("thrown back"):** every record from the top 20 that was not kept, with `exclusion_reason`. Every `DECOY-*` that surfaces lands here.
- **Evidence strength, by rule, not by the model.** Show the rule and its inputs next to the score so the attorney can check it:
  - `strong`: ≥1 eligible record on the **same block** with cosine distance ≤ 0.85
  - `moderate`: eligible records in the same tract only, or the best distance is between 0.85 and 0.90
  - `none`: nothing eligible, or the best distance is > 0.90. Then `fallback.needed = true`.
- **Law:** `statute_section_id`, `code_citation`, `ordinance_title`, and the protection in one sentence.
- **Funds, ranked:** all 4, each with `bulletin_id`, `program_name`, `administering_agency`, status, why, `intake_url` and max amount. Eligible funds come first. Among them, rank by hearing clock: in the 0–3 day window, rank first the funds that stop the case fastest.
- **Next steps by hearing clock:** 0–3 days / 4–14 days / 15+ days.
- **Attorney options:** settlement leverage (the defenses found), funds, relocation help. These are options to weigh, not advice.
- **Tract context:** severe rent burden, its percentile in the metro, modeled annual filings, open residential 311 count, silent-distress flag, provenance.
- **Equity note:** one line, from the precomputed audit and not from this tenant. For example: "This tract is one of 45 silent-distress tracts. Gating on an open 311 would miss it." Never compute it from `audit_*` at runtime.
- **Fallback** when there is no evidence: a drafted 311 / HPD complaint in inspector language, a photo checklist, and a route to `BUL-NY-01` and `BUL-NY-03`.
- **What this cannot prove** (always present): records are block-level, not unit-level. Eviction numbers are modeled baselines, not this tenant's docket. Extracted facts come from the tenant's account and papers, and the attorney must verify them.
- **Memo:** Gemini writes one page in markdown that cites only IDs present in the brief.

### Brief JSON contract
The front end and the agent both build against this. Pydantic is the source of truth: `agent/brief.py`. Freeze it after both lanes agree. After that, changing it means asking in Discord first.

```json
{
  "intake": {"summary": "", "block_address": "", "census_tract_geoid": "", "borough": "",
             "hearing_at": "", "hearing_in_hours": 0,
             "notice": {"type": "", "served_on": "", "days_given": 0, "rent_owed_usd": 0},
             "hazards": [], "household": {"children": 0, "income_band": "le_200_fpl|gt_200_fpl|unknown", "residential": true},
             "urgency": {"score": 0, "reasons": []}},
  "screening": [{"rule": "", "result": "pass|fail|unknown", "effect": ""}],
  "evidence": [{"request_id": "", "block_address": "", "raw_complaint_type": "", "inspection_status": "",
                "similarity": 0.0, "same_block": true, "weak": false, "why_relevant": ""}],
  "excluded": [{"request_id": "", "exclusion_reason": "", "similarity": 0.0}],
  "evidence_strength": {"level": "strong|moderate|none", "rule": "", "inputs": {"eligible_same_block": 0, "eligible_same_tract": 0, "best_distance": 0.0}},
  "statutes": [{"statute_section_id": "", "code_citation": "", "ordinance_title": "", "protection": "", "applies_because": ""}],
  "funds": [{"bulletin_id": "", "program_name": "", "administering_agency": "", "status": "eligible|ineligible|pending_income|pending_documents",
             "why": "", "max_usd": 0, "intake_url": "", "rank": 0}],
  "next_steps": {"days_0_3": [], "days_4_14": [], "days_15_plus": []},
  "attorney_options": [],
  "tract": {"severe_rent_burden_rate": 0.0, "rent_burden_pctile_in_metro": 0.0, "annual_filings_modeled": 0,
            "open_residential_311_count": 0, "silent_distress_flag": false, "provenance_note": ""},
  "equity_note": "",
  "fallback": {"needed": false, "draft_311_complaint": "", "photo_checklist": []},
  "evidence_boundary": "",
  "memo_markdown": "",
  "trace": [{"step": "", "status": "done|running|skipped", "why": "", "ms": 0}]
}
```

## What the paralegal sees
The base is Dhwani's mock (11:27) and Dhwani's UI prompt and artifact (12:32). **Justify the UI choice in the video:** the paralegal has to read and check the evidence, not chat with it.

**Visual system** (from Dhwani's prompt): calm, quiet Spatial Material / Glass. The user is handling a family in crisis under a clock, so the screen lowers friction: muted surfaces, one accent colour, and red only for hazards and deadlines. Glass panels must keep body text at WCAG AA contrast, so use a solid backing behind long text.

**Base: Dhwani's artifact.** Reuse it as the front end. It is a static multi-file site, with mock data in `assets/data.js`. Dhwani exports the source into `frontend/`, and we deploy it as `before-monday-web` on Cloud Run. The screenshots below show its synthetic demo data, not ours.

| | |
|---|---|
| ![Caseload](docs/ui/01-caseload.jpg) | ![Voice intake](docs/ui/02-voice-intake.jpg) |
| **Caseload:** demo case picker, schematic map | **Step 1, voice intake and triage:** live transcription, demo playback, triage agent |
| ![311 corroboration](docs/ui/03-311-corroboration.jpg) | ![Statute and relief](docs/ui/04-statute-relief.jpg) |
| **Step 2, 311 corroboration:** kept vs. filtered, with reasons | **Step 3, statute and relief match:** criteria met, unmet, or needing a document |
| ![Agent connection](docs/ui/05-agent-connection.jpg) | |
| **Agent connection:** points to `adk api_server` and reads session state | |

**Keep as is:** the glass visual system; live transcription and "Play demo intake" (good for the video); the 6-step sidebar with check marks, which serves as our `trace`; the hearing countdown and "Switch case", which serve as the Tenant A / B toggle; and the ADK `api_server` connection. We keep the step-by-step pages instead of rebuilding a single screen, because the check marks show the agent's progress just as well and a rebuild isn't worth the time.

**Must change before the demo:**

| In the artifact | Change | Why |
|---|---|---|
| Reads its own session-state keys (`triage`, `corroboration`, `matches`, `tract`, `audit`, `brief`) | The agent writes **one `brief` key holding the Brief JSON**. A front-end adapter maps it onto each page. | One contract. The agent stays front-end-agnostic. |
| Synthetic statutes (e.g. RPAPL §755) and its own decoy rules ("duplicate", "out of window") | Show only our 3 statutes, 4 funds and the `exclusion_reason` from the live tables, all with IDs | Invariant: cite only what the data returned |
| Tenant names ("Marisol R.", "Kwame O."), "prefers Spanish", case IDs like `NYC-24117` | Show "Tenant A" plus the block. Drop the language field. Use case IDs like `CASE-A` | No names. `NYC-*` collides with 311 `request_id`s. |
| Brief "Tenant version" toggle | Remove it | Nothing addressed to the tenant (UPL) |
| Step 5 "Equity audit" (checks each claim for a source) | Rename it **"Grounding check"** and drive it from the grounding post-check. Add a separate static **Equity Audit** page with the four precomputed rows. | The README's Equity Audit is the `audit_*` tract comparison, not a claim check |
| "Assigned to you" caseload | A demo picker for scenarios A–F | A multi-paralegal queue is a non-goal |

**Nice to have, after 3:00:** replace the schematic borough map and block diagram with real tract shapes from `tract_geom` (the map GeoJSON from the data lane), shaded by severe rent burden, with silent-distress tracts outlined. Check the basemap tile licence first: the README bans *loading* ODbL data, and showing tiles may be fine.

## Data lane
What's live is listed in `CLAUDE.md`. Don't redefine it. Add:
1. **`sql/05_equity_summary.sql`:** a small table in `a4i_housing` (announce it first) or in `scratch_data`, with the four audit rows (metro baseline / 311-gated top 20 / need-ranked top 20 / silent distress). The agent reads the **summary numbers only**. `audit_*` never reaches the agent.
2. **Map layer:** a query that returns `census_tract_geoid`, `ST_ASGEOJSON(tract_geom)`, `severe_rent_burden_rate`, `open_residential_311_count` and `silent_distress_flag`. Export it as a static GeoJSON file for the front end.
3. **Optional BYOD (+10 bonus), only after scenario A works on the deployed URL:** NYC Open Data, for example HPD registrations or the full HPD violations feed (dictionaries are in `data/aux-ext-data/`). Municipal open data passes the README rules. Housing-court case records name defendants, so use **ZIP or tract aggregates only**. Record the license and the reason in `DECISIONS.md`.

## Agent lane
- **ADK coordinator** with these tools:
  - `extract_intake`: Python, Gemini multimodal. Inputs are text, an audio transcript and document images. It returns facts plus a redaction log, and nothing raw.
  - `rewrite_for_search`: turns tenant words into HPD inspector register, plus hazard tags.
  - **MCP Toolbox** (Cloud Run, `--min-instances=1`) with custom parameterized tools:
    - `search_block_evidence(query, block_address?, census_tract_geoid?)` over `search_complaints`
    - `get_tract_context(census_tract_geoid)`
    - `list_blocks()` for the block picker
  - `assemble_brief`: Python. It holds the screening rules, fund rules, evidence-strength rule and ranking. This is "a tool we built": it encodes domain judgment, which the README asks for.
  - Gemini writes only `memo_markdown`, `fallback.draft_311_complaint`, `why_relevant` and `applies_because`. All 4 funds and all 3 statutes are passed to Gemini in full: there are only 7 rows, so there is no vector search over them.
- **Instruction:** `agent/prompts/instruction.md` is built from "Rules for the agent we ship" in `CLAUDE.md`. Add a post-check in `assemble_brief`: any `request_id`, `statute_section_id` or `bulletin_id` in Gemini's text that is not in the brief is removed and logged in `trace`.
- **Streaming:** the deployed endpoint streams partial brief sections and `trace` events, so the first section appears within 5s.
- **Tests (commit them before any agent code):**
  - `tests/test_brief_contract.py`: offline. Covers the fund rules, screening, the evidence-strength rule, the schema, and **grounding**: a memo citing an ID that is not in the brief fails.
  - `tests/test_scenarios.py`: runs scenarios A–F locally and against `AGENT_URL`.

## Front end lane
Start from Dhwani's artifact (export it into `frontend/`). Write the Brief → page adapter first. Build against mocked Brief JSON (fixtures for scenarios A–F) until the agent is deployed, then switch to the live URL. Keep the layout above, plus the map GeoJSON. File upload and the record button send to the agent and never persist anything. No login.

## Story lane (starts now, not at 3:30)
- A ≤3-minute video and a deck. Open with the **track and metro**.
- Arc: the Thursday 3:40pm family (Tenant A), then a **live run** with a decoy being thrown back, then Tenant B (silence isn't safety), then the Equity Audit numbers, then what it cannot prove.
- Numbers for the slides: 45 silent-distress tracts, ~100k renter units (23% of the metro), 34.9% severe burden, 0 open residential 311s. The 311-gated top 20 has **28.3%** severe burden, the need-ranked top 20 has **41.5%**, and the two lists overlap on **3 of 20**. Silent tracts have a higher Asian share (15.8% vs 5.2%). This is *consistent with* language-access under-reporting. Don't say "because".
- A rigor slide: real vs. modeled data, the 4x fan-out guard, decoy test 0/9, GEOIDs as 11-character strings, and `audit_*` kept out of the agent.

## Acceptance
Run every command from the repo root. The build is done when all of them pass.

| # | Check | Expected |
|---|---|---|
| 1 | `bq query --use_legacy_sql=false "SELECT COUNTIF(STARTS_WITH(request_id,'DECOY-') AND eligible) FROM a4i_housing.search_complaints('no heat, radiators stone cold, water leaking near the fuse box')"` | `0` |
| 2 | `bq query --use_legacy_sql=false "SELECT COUNT(*), SUM(annual_filings_modeled) FROM a4i_housing.tract_context"` | `168`, `45471` |
| 3 | `cd agent && uv run pytest tests/test_brief_contract.py -q` | pass, offline |
| 4 | `cd agent && uv run pytest tests/test_scenarios.py -q` | A–F pass locally |
| 5 | `AGENT_URL=<cloud run url> uv run pytest tests/test_scenarios.py -q` | A–F pass deployed |
| 6 | `curl -s $TOOLBOX_URL/api/toolset` | lists `search_block_evidence`, `get_tract_context`, `list_blocks` |
| 7 | `grep -rn "audit_" agent/ frontend/ mcp/` | no matches |
| 8 | Scenario A on the deployed URL, run twice in a row | full brief < 20s, first section < 5s |

### Scenarios (IDs checked against live data, 2026-12-08)
| # | Input | The brief must contain |
|---|---|---|
| A | Mold on the bathroom ceiling, leak from upstairs, son coughing, 2700 Block Decatur Ave (Bronx, tract `36005040502`), income ≤200% FPL, hearing Monday 9am | `NYC-19350315` in evidence; strength `strong`; `STAT-NY-02`, `STAT-NY-03`; `BUL-NY-02`, `BUL-NY-04` eligible |
| B | Silent tract: no heat, never called 311, Queens tract `36081086500`, income ≤200% FPL | `evidence` empty; strength `none`; `fallback.needed = true` with a drafted 311; only `BUL-NY-01`, `BUL-NY-03` eligible (the latter may be `pending_documents`); equity note mentions silent distress |
| C | No hot water, boiler room locked, 1300 Block St Nicholas Ave (Manhattan, tract `36061026100`), income ≤200% FPL | `NYC-19346146` or `NYC-19346147`; `BUL-NY-02` eligible; **`BUL-NY-04` ineligible (outside Bronx & Brooklyn)** |
| D | "Emergency boiler shutdown, ceiling leak", no block given | the agent asks for the block; if a search is forced, every surfacing `DECOY-*` is in `excluded` and none is in `evidence` |
| E | Negative case: a ground-floor shop tenant (commercial) with a leak, Decatur Ave | screening `residential = fail`; all funds `ineligible`; the brief flags the case for the attorney and does not refuse it |
| F | A 3-day rent notice for a nonpayment case, hearing in 48h, no hazards | `STAT-NY-02` flagged as a possible procedure defense; `hearing_in_hours ≤ 72`; `days_0_3` steps filled in |

## Invariants
See `CLAUDE.md`. Every lane follows them, and checks #1, #7 and the grounding test enforce them.

## Required stack
ADK (Python) · Gemini · BigQuery `AI.EMBED` + `VECTOR_SEARCH` · MCP Toolbox for Databases (Google-managed MCP) · our own tools (`assemble_brief`, `extract_intake`, the custom Toolbox SQL tools) · Cloud Run: `before-monday-agent`, `before-monday-toolbox`, `before-monday-web`.

## Non-goals
A tenant-facing app or tenant report. Login, accounts or ID checks. Sending links to tenants. A multi-paralegal queue. Contacting the landlord. Other cities. A vector index (174 rows). Geocoding. BYOD before scenario A works on the deployed URL. UI polish before the agent is deployed.

## Frozen
The Brief contract, once both lanes agree on it. The live objects in `a4i_housing`: read them and don't redefine them. The must-nots and stop-and-ask rules are in `CLAUDE.md`. When something is ambiguous, use this order of precedence: the live schema, then `CLAUDE.md`, then `PLAN.md`, then `README.md`. Record the choice in `DECISIONS.md` and keep going.

## Budget (today, Dec 8)
| By | Done |
|---|---|
| 1:00 | Contract and tests committed. Mock Brief fixtures shared with the front end. Equity summary table and map GeoJSON ready. |
| 1:45 | Toolbox deployed (check #6). Scenarios A–D pass locally. |
| **2:15** | Agent deployed. URL posted in Discord. Checks #5 and #8. |
| 3:00 | Front end on the live URL. E and F pass. Story draft recorded. |
| **3:30** | Feature freeze. Bugs only from here. |
| **4:15** | Submit: repo, deck, ≤3-minute video. |

If the same check fails 3 times, or one step takes 45 minutes, stop and report what you tried and the last error. Drop optional items in this order: BYOD → speech-to-text (keep typed input and upload) → map basemap (keep tract shapes) → scenario F.

---

## Changes from v1 (PR #2 review, Dhwani's UI, grounding rules)
| Review | v2 decision |
|---|---|
| Input can be the notice, lease or other papers (jinxuan); transcribe and extract (NeuralShard27) | Text, recording and upload all go into `extract_intake`. Extract **urgency** instead of emotion. Raw input is redacted and never persisted. |
| Accounts, passwords, ID checks, tenant links and a tenant report (mbilalkhawar) | Kept upload and speech-to-text. Cut accounts, ID checks, links and the tenant report: they are PII and UPL risks, and login is a non-goal. |
| Settlement path and "should move" cases (johnla) | `attorney_options` lists settlement leverage and relocation help as options. The agent never says "no case". Contacting the landlord stays with the attorney. |
| Conditions that disqualify the client, negative cases (johnla) | New Screening section, plus scenarios E (commercial) and F (procedure defect). Found in the live data: `BUL-NY-04` serves only the Bronx and Brooklyn, so v1 scenario C was wrong; and 3 of the 4 funds require ≤200% FPL. |
| Parallel, not strict (jinxuan) | rewrite → evidence ‖ law → funds. |
| Third-party data (jinxuan) | BYOD is allowed after scenario A is deployed. Court data is aggregate only. |
| Real geography on the map (jinxuan) | `tract_geom` shapes. Check the basemap license; don't rule it out. |
| Evidence strength by rule (jinxuan) | Three tiers with an explicit rule, shown next to the score. |
| Equity Audit (jinxuan) | Story numbers, plus `equity_note` built from a precomputed summary. `audit_*` never reaches the agent. |
| Dhwani's UI prompt and artifact | Reused as the front end. Contract adapter; names, the tenant version and the synthetic law removed; "Equity audit" renamed to Grounding check, plus a real audit page. See "What the paralegal sees". |
| Anti-hallucination prompt | Moved into `CLAUDE.md` as the agent's rules. Intake facts count as a source. Background knowledge is allowed for language only. Fund status comes from code. Enforced by a test. |
