# CLAUDE.md

This is the team repo for the Agents for Impact 2026 housing challenge (NYC, Dec 8). We are building **Before Monday**, an agent for the **legal-aid paralegal**, not the tenant. The paralegal types a family's story in and gets a Brief an attorney can review that night.

- The build spec is in `PROMPT.md`: goal, acceptance checks, invariants, frozen contract, and when to stop.
- The challenge rules and judging criteria are in `README.md`.
- Decisions you make while building go in `DECISIONS.md`, one line each: `date · question · choice · why`.

## GCP
- Project `qwiklabs-gcp-00-a2d013133036`, location `US`, dataset `a4i_housing`, metro **New York**. The whole team shares the project as Owner.
- Vertex connection `us.a4i-vertex`. The embedding model is `gemini-embedding-2` (3072 dims).
- To check columns, run `bq show --schema a4i_housing.<name>`. If the live table and a doc disagree, trust the live table.

## Live objects
| Object | What it is |
|---|---|
| `municipal_311_housing_complaints` | 165 open HPD violations (real) and 9 `DECOY-NEWY-*` rows |
| `acs_tract_housing_tenure` | 168 tracts of real ACS data, including `audit_*` columns |
| `court_eviction_filings` | 4 quarters per tract, **modeled** |
| `rental_relief_program_bulletins`, `municipal_housing_ordinance_statutes` | 4 funds (`BUL-NY-01..04`) and 3 statutes (`STAT-NY-01..03`) |
| `complaints_embedded` → `complaints_scored` | complaint narratives with vectors, plus `eligible` and `exclusion_reason` |
| `search_complaints(query)` | table function returning the top 20 by cosine distance, with `eligible`, `exclusion_reason` and `similarity` |
| `tract_context` | one row per tract, with filings already aggregated, percentiles and `silent_distress_flag`. It has no `audit_*` columns. |

## Gotchas
- **Never run `scripts/load.sh`.** It replaces the whole dataset for everyone. Someone already reset it to San Francisco once.
- Decide eligibility from the `eligible` column (Residential, open, status `Open*`), not from the `DECOY-` prefix.
- Embed queries with `gemini-embedding-2`. Other models give noise against the stored vectors, around 0.97 distance.
- `VECTOR_SEARCH` uses Euclidean distance unless you pass `distance_type => 'COSINE'`. It does not accept views, and `top_k` runs before any outer `WHERE`.
- Real 311 text is inspector boilerplate, like `§ 27-2031 ... PROVIDE HOT WATER`. Rewrite the tenant's words into that register before searching. A cosine distance above ~0.85 is weak corroboration; say so.
- Decoys are written like tenant speech, so they rank **first** on plain-language queries. The eligibility filter is what removes them.
- Aggregate `court_eviction_filings` by tract before any join, or rows inflate 4x.
- Keep GEOIDs as 11-character `STRING`s.
- `audit_*` columns are for the Equity Audit only. Keep them out of prompts, tools, ranking and embeddings.
- 130 of 168 tracts have no open residential 311 case. These silent tracts are a finding, not a bug: route them to the funds that don't require an open case (`BUL-NY-01`, `BUL-NY-03`) and draft a 311 complaint.

## Working here
- Use `uv` for Python. Run ADK locally with `adk web` from `agent/`.
- Use one branch per lane (`data`, `agent`, `frontend`, `story`), and merge to `main` only code that runs.
- Put experiments in a `scratch_<name>` dataset. Announce any change to a shared object's columns in Discord first.
- Don't edit a test after it is committed. Fix the code, or ask.
- Keep secrets in `.env`, which git ignores. Never commit them.
- Don't store or log tenant names or unit numbers. Keep only the block and the building.
