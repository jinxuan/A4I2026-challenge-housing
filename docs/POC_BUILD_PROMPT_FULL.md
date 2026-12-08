# POC Build Prompt: Before Monday — NYC Tenant Stabilization Navigator

Paste this whole file into your coding agent (Antigravity `agy`, Claude Code, Gemini CLI). It is written for the agent; humans can read it too. Work happens in this repo, against the team's live GCP project.

---

## 1. Mission

Build a deployed ADK agent that a right-to-counsel paralegal in New York City uses at intake. A tenant describes a habitability crisis in plain words and names their block; the agent returns a **Brief**: corroborating open 311/HPD violations on that block, the decoys it rejected and why, the matching statute and relief funds, tract context, and a draft intake memo the supervising attorney reviews tonight.

**Brief** is the leading word for this build. Every component exists to put a correct, cited line into the Brief. When unsure whether to build something, ask: which Brief field does it fill?

The human decides. The agent assembles evidence and states what the evidence cannot prove; it never tells the tenant they will win.

## 2. The user and the moment

> 3:40 pm Thursday, Bronx legal-aid office. A mother of two from the 2700 block of Decatur Avenue holds a 14-day rent demand; the nonpayment hearing is Monday 9 am. "There's black mold all over the bathroom ceiling, it leaks when the upstairs neighbor showers, and my son keeps coughing."

The paralegal has twenty minutes. They need: is there city-record proof of this condition on her block, which defense applies, which fund pays fastest, and a memo draft.

## 3. Ground truth: what already exists

| Thing | Where | State |
|---|---|---|
| GCP project | `qwiklabs-gcp-00-a2d013133036`, location `US` | live, shared by the whole team |
| Dataset | `a4i_housing`, metro **New York** | loaded and validated |
| Raw tables | `municipal_311_housing_complaints` (174), `acs_tract_housing_tenure` (168), `court_eviction_filings` (672 = 168 tracts × 4 quarters), `rental_relief_program_bulletins` (4), `municipal_housing_ordinance_statutes` (3) | loaded |
| Vertex connection | `us.a4i-vertex`, service account has `roles/aiplatform.user` | working |
| Embeddings | `a4i_housing.complaints_embedded` (174 rows, 3072-dim, `gemini-embedding-2`) | built |
| Serving-layer SQL (tested) | `docs/data-lane-handoff.html`, objects `search_complaints`, `tract_context`, `relief_embedded`, `relief_matches`, `equity_audit` | written, **not yet created** |

Read `docs/data-lane-handoff.html` for every column and the tested SQL. Run `bq show --schema a4i_housing.<table>` when you need a type; trust the live table over any doc.

Facts about this data that shape the design:

- The 165 real 311 rows are **all open HPD violations** (Class C 73, B 60, A 32). Their text is inspector boilerplate (`§ 27-2031 ADM CODE PROVIDE HOT WATER AT ALL HOT WATER FIXTURES...`). Tenants speak plain English. Bridge the two: rewrite the tenant's words into HPD-code language before embedding the query.
- The 9 `DECOY-NEWY-*` rows are written in tenant-like language, so they rank **first** on plain-language queries. Measured: for "radiators stone cold, water dripping near the fuse box", ranks 1, 2, 3 and 6 are decoys.
- `VECTOR_SEARCH` defaults to **Euclidean** distance. Pass `distance_type => 'COSINE'`. `top_k` runs before the outer `WHERE`; request 15–20.
- 311 rows cover only 38 of 168 tracts with an open residential case. 130 tracts are **silent**: no city record at all, including some of the highest-burden tracts in the dataset.
- Eviction filings are **modeled**, not court dockets. ACS and 311 are real public records. 311 here is a 165-row sample of HPD data, not the full city feed.

## 4. What to build, in order

Each step ends on a completion criterion. Move on only when it holds.

### Step 1 — Serving layer in BigQuery

Create `sql/` in the repo. Put each object from `docs/data-lane-handoff.html` in its own file (`sql/01_search_complaints.sql`, `02_tract_context.sql`, `03_relief.sql`, `04_equity_audit.sql`) and a `sql/validate.sql`. Run them with `bq query --use_legacy_sql=false < file`.

**Done when** `validate.sql` returns all-pass for:
- `search_complaints('no heat no hot water for days', 15)`: every `DECOY-*` row has a non-null `exclusion_reason`; every row with null `exclusion_reason` is `Residential` and open.
- `tract_context`: 168 rows, `SUM(filings_4q) = 45471`, no column name starting `audit_`.
- `relief_embedded`: 7 rows (4 programs + 3 statutes), all with embeddings.
- Every `census_tract_geoid` is an 11-character string.

### Step 2 — MCP Toolbox with custom tools

Write `mcp/tools.yaml` for [MCP Toolbox for Databases](https://github.com/googleapis/mcp-toolbox) with a BigQuery source on this project and three parameterized custom tools:

| Tool | Calls | Params |
|---|---|---|
| `search_block_evidence` | `search_complaints(@intake, 20)` filtered to the block (`block_address`) or, if none, the tract | `intake` (HPD-style text), `block_address`, `census_tract_geoid` |
| `get_tract_context` | `tract_context` | `census_tract_geoid` |
| `match_relief` | `relief_matches(@intake)` | `intake` |

Return rejected rows too (with `exclusion_reason`): the Brief shows them.

Deploy Toolbox to Cloud Run with `--min-instances=1` (no cold start during the recorded demo). **Done when** each tool returns rows for the Decatur Avenue scenario through the deployed Toolbox URL.

### Step 3 — ADK agent

In `agent/`, a Python ADK app (`uv` for dependencies). Read the model name from env `GEMINI_MODEL`; set it to the newest Gemini Flash model available on Vertex in this project, confirmed by one smoke-test call.

Structure:
- `root_agent`: coordinator. Asks follow-ups only for what the Brief needs (block, hearing date, household income band vs 200% FPL, what the tenant observed). Calls tools, never writes SQL itself.
- `rewrite_intake` (Python function tool, **the team's custom tool**): Gemini turns the tenant's words into (a) HPD-code-style search text, (b) hazard categories from {heat, hot_water, mold, water_leak, electrical, pests, lead_paint, fire_safety, doors_windows}, (c) hours until hearing.
- MCP tools from Step 2, consumed via ADK's MCP toolset against the Toolbox URL.
- `assemble_brief` (Python function tool): builds the Brief JSON in section 6 from tool outputs; applies the fund rules (section 7). Deterministic code, so eligibility never depends on the model's mood.

**Done when** `adk web` produces a valid Brief for all four scenarios in section 5.

### Step 4 — Deploy

`adk deploy cloud_run` (or Agent Runtime). **Done when** the public URL returns the Decatur Avenue Brief in under 20 seconds, twice in a row. Post the URL in the team channel immediately; front end and story lanes are waiting on it.

### Step 5 — Front end

Start on `adk web` against the deployed agent. If time remains after Step 4, a single page: intake box + block picker on the left, Brief card on the right with an "Excluded & why" panel. Build against the JSON in section 6 from minute one, using a mocked Brief until the agent is live.

**Done when** the recorded demo runs end to end on it.

### Step 6 — Equity Audit numbers

Run `sql/04_equity_audit.sql`. Put the table in the deck. Baseline already measured: tracts with an open 311 case are 57.6% Hispanic / 4.7% Asian (population-weighted); silent tracts are 32.0% Hispanic / 14.8% Asian. Requiring an open 311 case for funding systematically under-serves the silent tracts; the fallback path in scenario C is the product's answer.

## 5. Scenarios (real data; use these for dev, eval and the demo video)

| # | Tenant says | Location | Expected Brief |
|---|---|---|---|
| A (hero) | "Black mold all over the bathroom ceiling, it leaks when upstairs showers, my son keeps coughing. Court Monday." | 2700 Block Decatur Avenue, Bronx, tract `36005040502` | Corroborated: 11 open violations on the block incl. Class C mold `NYC-19350315`. Statute: Spiegel defense (`STAT-NY-03`) + RPL § 235-b (`STAT-NY-02`). Funds: `BUL-NY-02` (requires open case: satisfied), `BUL-NY-04`. Tract: 32.1% severe rent burden, 368 modeled filings/yr. |
| B | "No hot water for a week, the super keeps the boiler room locked." | 1300 Block St Nicholas Avenue, Manhattan, tract `36061026100` | Corroborated: Class C `NYC-19346146`, `NYC-19346147` (hot water; heating system access locked). Funds: `BUL-NY-04` (heat/hot water), `BUL-NY-02`. |
| C (silent) | "Radiators cold for two weeks, landlord ignores texts. I never called 311." | Queens tract `36081086500` (47.0% severe burden, zero 311 records) | No corroboration. Brief says so plainly, drafts an HPD/311 heat complaint with a photo checklist, routes to funds with `requires_open_habitability_case = FALSE` (`BUL-NY-01` One Shot Deal, `BUL-NY-03` CityFHEPS). |
| D (trap) | "Emergency boiler shutdown, no heat, water leaking from the ceiling." | no block given | Agent asks for the block. If the paralegal says "just search", the raw top hits are `DECOY-NEWY-01` (commercial), `DECOY-NEWY-04` (closed-abated), `DECOY-NEWY-07` (no violation); the Brief lists them under Excluded with reasons and cites none. |

Confirm the IDs above against the live tables before hard-coding any expectation; they were read on 2026-12-08.

## 6. Brief contract (front end and agent agree on this JSON)

```json
{
  "intake": {"summary": "", "block_address": "", "census_tract_geoid": "", "hearing_in_hours": 0, "hazards": []},
  "evidence": [{"request_id": "", "block_address": "", "hpd_class": "C", "raw_complaint_type": "", "inspection_status": "", "created_date": "", "similarity": 0.0, "why_relevant": ""}],
  "excluded": [{"request_id": "", "exclusion_reason": "commercial_property|closed_abated|closed_no_violation|other_block", "similarity": 0.0}],
  "statutes": [{"statute_section_id": "", "code_citation": "", "protection": ""}],
  "funds": [{"bulletin_id": "", "program_name": "", "eligible": true, "why": "", "intake_url": ""}],
  "tract": {"severe_burden_rate": 0.0, "burden_pctile": 0.0, "filings_4q": 0, "filings_pctile": 0.0, "open_res_311": 0, "provenance_note": ""},
  "fallback": {"needed": false, "draft_311_complaint": "", "photo_checklist": []},
  "evidence_boundary": "",
  "memo_markdown": ""
}
```

`evidence_boundary` is always filled. Default text: block-level public records corroborate conditions on the block, not inside this tenant's unit; eviction figures are modeled neighborhood baselines, not this tenant's court docket.

## 7. Rules the agent follows

- **Cite only rows whose `exclusion_reason` is null.** Every evidence line carries its `request_id`; every fund its `bulletin_id`; every statute its `statute_section_id`.
- **Fund eligibility is code, not judgment:** a fund with `requires_open_habitability_case = TRUE` is eligible only when `evidence` is non-empty. All four NYC funds are residential-only and income-capped at 200% FPL; ask for the income band when unknown and mark eligibility "pending income" rather than guessing.
- **Hearing clock:** under 72 hours, rank the Spiegel defense and funds with immediate disbursement first and say so in the memo.
- **Demographics:** the agent works from habitability, rent burden, filings and income. `audit_*` columns live only in the Equity Audit query.
- **Privacy:** take a block, never a unit number or the tenant's name; the memo uses "the tenant".

## 8. Out of scope for the POC

Each item has the in-scope substitute beside it.

| Leave out | Do instead |
|---|---|
| Address geocoding, maps APIs | Block picker fed by `SELECT DISTINCT block_address`, plus a tract picker for silent-tract scenarios |
| Vector indexes | Brute-force search (`use_brute_force`); 174 rows is far below index size |
| Re-embedding the corpus per request | Embed once into tables; embed only the query at request time |
| Login, multi-paralegal case queue, Firestore | Single-session agent; mention the queue as future work in the deck |
| Any new data source | The five tables; BYOD only after Step 4 is live and only public-domain / CC0 / municipal open data |
| Other metros | New York only |
| Custom UI before the agent is deployed | `adk web` until Step 4 is done |
| Re-running `scripts/load.sh` | The data is loaded; a reload overwrites the whole dataset for everyone |

## 9. Constraints

**Required stack (missing any one is judged down):** ADK in Python · Gemini · BigQuery with `AI.EMBED` + `VECTOR_SEARCH` (the differentiator) · at least one Google-managed MCP server consumed (MCP Toolbox for Databases or the BigQuery MCP server) · at least one tool the team wrote (`rewrite_intake`, `assemble_brief`) · deployed on Cloud Run or Agent Runtime.

**Shared project:** the whole team is Owner on one project. New BigQuery objects go in `a4i_housing` under the names in this file; experiments go in a `scratch_<name>` dataset. Cloud Run services are named `before-monday-agent` and `before-monday-toolbox`. Announce any change to an output column in the team channel before making it.

**Data honesty, stated in the deck and the video:** 311 and ACS are real public records; eviction filings are modeled; 311 is a 165-row HPD sample; nine rows are planted decoys; a block-level record is not unit-level proof.

**Code:** GEOIDs stay `STRING` end to end. Python with `uv`. One branch per lane (`data`, `agent`, `frontend`, `story`); merge to `main` only what runs. Secrets stay out of git (`.env` is ignored).

**Clock (4.5 h total):** 0:30 Brief JSON agreed · 1:30 agent answers scenario A locally · 2:15 agent deployed · 3:00 end-to-end on the demo surface · 3:30 feature freeze · 4:15 submitted.

## 10. Definition of done for the POC

1. Deployed URL answers scenarios A–D with valid Brief JSON.
2. `sql/validate.sql` is all-pass and screenshotted for the deck.
3. Equity Audit table with real numbers is in the deck.
4. A 3-minute video shows scenario A live (pausing on the Excluded panel), then scenario C's fallback, then architecture and data provenance.
