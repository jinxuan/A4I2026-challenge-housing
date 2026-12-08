# POC Build Prompt — Before Monday (NYC)

Build a deployed ADK agent for a NYC legal-aid paralegal. Input: a tenant's plain-language complaint + their block. Output: a **Brief** — open HPD violations on that block that corroborate it, decoys rejected and why, matching statute + relief funds, tract context, and a draft memo. The attorney decides; the agent states what the evidence can't prove.

Data is live in GCP project `qwiklabs-gcp-00-a2d013133036`, dataset `a4i_housing` (New York), with `complaints_embedded` built and connection `us.a4i-vertex` ready. Tested SQL for the serving layer is in `docs/data-lane-handoff.html`.

## Do
1. **Serving layer** (`sql/`): create `search_complaints(intake, k)`, `tract_context`, `relief_embedded` + `relief_matches`. Use `distance_type => 'COSINE'` and `top_k` 15–20. Done when every `DECOY-*` row gets an `exclusion_reason` and `tract_context` has 168 rows summing to 45,471 filings.
2. **MCP Toolbox** on Cloud Run (`--min-instances=1`) with 3 custom tools: `search_block_evidence`, `get_tract_context`, `match_relief`.
3. **ADK agent** (Python, `uv`): coordinator + two custom Python tools — `rewrite_intake` (tenant words → HPD-code language + hazard tags + hours to hearing) and `assemble_brief` (deterministic JSON + fund rules).
4. **Deploy** to Cloud Run by 2:15 and post the URL. Use `adk web` as the UI until then.
5. **Test on 4 real scenarios:**
   - A: mold/leak, 2700 Block Decatur Ave, Bronx → 11 open violations, Spiegel defense, `BUL-NY-02`/`04`
   - B: no hot water, 1300 Block St Nicholas Ave → Class C hot-water cases, `BUL-NY-04`
   - C: no heat, silent Queens tract `36081086500` → no evidence; draft a 311 complaint; route to `BUL-NY-01`/`03`
   - D: generic "boiler shutdown" query → decoys rank top and all get excluded
6. **Equity Audit**: run `equity_audit`, put the numbers in the deck.

## Rules
- Cite only rows with a null `exclusion_reason`, always with their IDs.
- A fund that requires an open case is eligible only when evidence exists.
- Always state the evidence boundary: block-level, not unit-level; filings are modeled.
- Keep GEOIDs as strings.

## Don't
- Re-run `load.sh` (it overwrites everyone's data).
- Use `audit_*` columns anywhere except the Equity Audit.
- Build geocoding, login, a vector index, other metros or new data sources. Use a block picker instead.
- Build a custom UI before the agent is deployed.
- Put names or unit numbers in the memo.

## Must use
ADK · Gemini · BigQuery `AI.EMBED` + `VECTOR_SEARCH` · a Google-managed MCP server · a team-written tool · Cloud Run / Agent Runtime.
