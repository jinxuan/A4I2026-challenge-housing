# Build prompt: Before Monday (NYC)

Paste this file into your coding agent (Claude Code, `agy`, Gemini CLI). Project facts and gotchas are in `CLAUDE.md`.

## Goal
Ship a deployed ADK agent that a legal-aid paralegal uses to turn a tenant's spoken story into a **Brief** an attorney can review that night: corroborating evidence, matching statutes, the relief funds the family qualifies for, and a draft memo.

## Reference
- **User and moment:** A family walks into a Bronx legal-aid office on Thursday with a nonpayment hearing on Monday at 9am. The paralegal types the story in, answers the agent's follow-up questions, and watches the Brief fill in. The tenant never touches the tool.
- **Hero persona:** a mother of two on the 2700 block of Decatur Ave, Bronx (tract `36005040502`). There is black mold on the bathroom ceiling, water leaks from upstairs, and her son is coughing.
- **Challenge brief:** `README.md`, including the sections "What you're building", "Your output artifact" and "How you'll be judged".
- **Live BigQuery objects** (already built, see `CLAUDE.md`): `search_complaints(query)` returns the top 20 matches with `eligible` and `exclusion_reason`; `tract_context` has one row per tract.
- **UI shape:** a paralegal workspace, not a chat log. Intake is on the left. The Brief card fills in live on the right, with an "Excluded & why" panel.

## Acceptance
Run every command from the repo root. The build is done when all of them pass.

| # | Command | Expected |
|---|---|---|
| 1 | `bq query --use_legacy_sql=false "SELECT COUNTIF(STARTS_WITH(request_id,'DECOY-') AND eligible) FROM a4i_housing.search_complaints('no heat, radiators stone cold, water leaking near the fuse box')"` | `0` |
| 2 | `bq query --use_legacy_sql=false "SELECT COUNT(*), SUM(annual_filings_modeled) FROM a4i_housing.tract_context"` | `168`, `45471` |
| 3 | `cd agent && uv run pytest tests/test_brief_contract.py -q` | all pass: the fund rules and the Brief schema, offline, with no GCP calls |
| 4 | `cd agent && uv run pytest tests/test_scenarios.py -q` (against `adk web` locally) | scenarios A–D pass |
| 5 | `AGENT_URL=<cloud run url> uv run pytest tests/test_scenarios.py -q` | A–D pass against the deployed service |
| 6 | `curl -s $TOOLBOX_URL/api/toolset` | lists `search_block_evidence`, `get_tract_context` |
| 7 | `grep -rn "audit_" agent/ --include=*.py` | no matches |

Scenarios for `test_scenarios.py`. Check the IDs against the live tables before you hard-code them.

| # | Input | The Brief must contain |
|---|---|---|
| A | mold and leak, 2700 Block Decatur Ave | ≥1 eligible violation including `NYC-19350315`; statutes `STAT-NY-02` and `STAT-NY-03`; funds `BUL-NY-02` and `BUL-NY-04` eligible |
| B | no hot water, boiler room locked, 1300 Block St Nicholas Ave | `NYC-19346146` or `NYC-19346147`; `BUL-NY-04` eligible |
| C | no heat, never called 311, Queens tract `36081086500` | `evidence` empty; `fallback.needed = true` with a drafted 311 complaint; only `BUL-NY-01` and `BUL-NY-03` eligible |
| D | "emergency boiler shutdown, ceiling leak", no block given | the agent asks for the block; if the paralegal forces a search, every `DECOY-*` row lands in `excluded` and none in `evidence` |

## Invariants
- `evidence` cites only rows with `eligible = true`, each with its `request_id`. Every statute carries its `statute_section_id` and every fund its `bulletin_id`.
- Fund eligibility is decided in Python, not by the model. A fund with `requires_open_habitability_case = TRUE` is eligible only when `evidence` is not empty. If the income band is unknown, mark the fund `pending_income` instead of guessing.
- `evidence_boundary` is always filled in. Records are block-level, not unit-level, and eviction figures are modeled baselines, not this tenant's docket.
- `audit_*` columns never reach prompts, tools, ranking or embeddings. They appear only in the Equity Audit query.
- The agent never stores or outputs a name or a unit number. It keeps the block and the building only. The memo says "the tenant".
- GEOIDs stay 11-character `STRING`s from end to end.
- Query embeddings use `gemini-embedding-2`, and searches use cosine distance.

## Performance
- A complete Brief for scenario A takes under 20s end to end on the deployed URL, measured on 2 runs in a row.
- The first Brief field (intake summary or tract context) appears within 5s.
- MCP Toolbox runs on Cloud Run with `--min-instances=1`, so the demo has no cold start.

## Non-goals
- A UI for tenants, login, or a queue of cases shared by several paralegals.
- Geocoding or a maps API. Use a block picker fed by `SELECT DISTINCT block_address`, plus a tract picker for silent tracts.
- Vector search over the 4 funds and 3 statutes. Pass all 7 rows to Gemini.
- A vector index, because 174 rows is fine with brute force.
- Metros other than New York.
- New data sources before scenario A works on the deployed URL.
- Polishing the custom UI before the agent is deployed. Use `adk web` until then.

## Frozen
- **The Brief JSON contract.** The front end and the agent both build against it. Changing it requires asking first.
  ```json
  {
    "intake": {"summary": "", "block_address": "", "census_tract_geoid": "", "hearing_in_hours": 0, "hazards": []},
    "evidence": [{"request_id": "", "block_address": "", "raw_complaint_type": "", "inspection_status": "", "similarity": 0.0, "weak": false, "why_relevant": ""}],
    "excluded": [{"request_id": "", "exclusion_reason": "", "similarity": 0.0}],
    "statutes": [{"statute_section_id": "", "code_citation": "", "protection": ""}],
    "funds": [{"bulletin_id": "", "program_name": "", "status": "eligible|ineligible|pending_income", "why": "", "intake_url": ""}],
    "tract": {"severe_rent_burden_rate": 0.0, "rent_burden_pctile_in_metro": 0.0, "annual_filings_modeled": 0, "open_residential_311_count": 0, "silent_distress_flag": false, "provenance_note": ""},
    "fallback": {"needed": false, "draft_311_complaint": "", "photo_checklist": []},
    "evidence_boundary": "",
    "memo_markdown": ""
  }
  ```
- **Live BigQuery objects in `a4i_housing`:** the 5 raw tables, `complaints_embedded`, `complaints_scored`, `search_complaints`, `tract_context`. Read them and don't redefine them.
- **Layout:** `agent/` holds the ADK app, `agent/tests/` the tests, `mcp/tools.yaml` the Toolbox config and `frontend/` the UI. The Cloud Run services are `before-monday-agent` and `before-monday-toolbox`.

## May change / must not
**May change:** anything inside `agent/`, `mcp/`, `frontend/` and `agent/tests/`, up to the point where the tests are committed. New objects in a `scratch_<name>` dataset.

**Must not:**
- Edit tests after their first commit to make them pass. Fix the code instead. If a test is wrong, stop and ask.
- Add dependencies beyond `google-adk`, `google-cloud-bigquery`, `toolbox-core`, `pydantic`, `pytest` and `httpx`, unless the required stack can't run without the new one. Record the reason in `DECISIONS.md`.
- Run `scripts/load.sh`, or `CREATE OR REPLACE` anything in `a4i_housing`.
- Commit secrets or `.env`.

## Build order
Move to the next step only when the current step's check passes.
1. **Contract and tests first.** Write the Brief Pydantic model, `assemble_brief` with the fund rules, and `tests/test_brief_contract.py` and `tests/test_scenarios.py`. Commit them. Check: #3 passes, and #4 fails cleanly.
2. **Toolbox.** Write `mcp/tools.yaml` with `search_block_evidence(query, block_address?, census_tract_geoid?)` and `get_tract_context(census_tract_geoid)`, and deploy it. Check: #6.
3. **Agent.** Set up a coordinator with these tools: `rewrite_intake`, a team-written Python tool that turns tenant words into HPD inspector language plus hazard tags plus hours until the hearing; the Toolbox MCP tools; and `assemble_brief`. Gemini drafts the memo and the 311 fallback. Check: #4.
4. **Deploy.** Run `adk deploy cloud_run`, then post the URL in Discord. Check: #5 and the performance targets.
5. **Front end.** Build the workspace against a mocked Brief, then switch it to the live URL. Check: scenario A runs end to end in the UI.

## When ambiguous
Use this order of precedence: the live table schema (`bq show --schema`), then `CLAUDE.md`, then this file, then `README.md`. Pick the option that keeps the invariants, record it in one line in `DECISIONS.md` (`date · question · choice · why`), and keep going.

## Must stop and ask
- Any change to the Brief JSON contract, or to an output column of a shared BigQuery object.
- Any write outside `scratch_*`, or any action that would overwrite a teammate's Cloud Run service.
- A scenario ID in the table above that doesn't exist in the live data.
- Adding a data source. Check the license first: only public domain, CC0 or municipal open data is allowed.
- A test that seems wrong.
- Anything that would put `audit_*`, names or unit numbers into the agent path.

## Budget
- Deploy by **2:15pm**, freeze features at **3:30pm**, and submit by **4:15pm**. After the freeze, fix bugs only.
- Stop and report after **3 consecutive failed attempts** at the same check, or after **45 minutes** on one build step. Include what you tried and the last error.
