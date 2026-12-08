# AGENTS.md

Team repo for the Agents for Impact 2026 housing challenge (NYC, Dec 8). The goal and scope are in `PROMPT.md`. The challenge rules are in `README.md`.

## GCP
- Project `qwiklabs-gcp-00-a2d013133036`, location `US`, dataset `a4i_housing`. The whole team shares it as Owner.
- Vertex connection `us.a4i-vertex`. Embedding model: `gemini-embedding-2` (3072 dims).
- Check columns with `bq show --schema a4i_housing.<name>`. If the live table and a doc disagree, the live table is right.

## Live objects (New York)
| Object | What it is |
|---|---|
| `municipal_311_housing_complaints` | 165 open HPD violations (real) + 9 `DECOY-NEWY-*` |
| `acs_tract_housing_tenure` | 168 tracts, real ACS, includes `audit_*` |
| `court_eviction_filings` | 4 quarters per tract, **modeled** |
| `rental_relief_program_bulletins`, `municipal_housing_ordinance_statutes` | 4 funds, 3 statutes |
| `complaints_embedded` → `complaints_scored` | narratives with vectors, plus `eligible` and `exclusion_reason` |
| `search_complaints(query)` | table function: top 20 by vector search, with an eligibility verdict |
| `tract_context` | one row per tract, quarters pre-aggregated, no `audit_*` |

## Gotchas
- **Never run `scripts/load.sh`.** It replaces the whole dataset for everyone. At 10:30 someone reset it to San Francisco.
- Decide eligibility from `eligible` (Residential, open, `Open*` status), not from the `DECOY-` prefix.
- Embed queries with `gemini-embedding-2`. Any other model gives noise against the stored vectors.
- `VECTOR_SEARCH` uses Euclidean distance unless you pass `distance_type => 'COSINE'`. It does not accept views as input.
- Real 311 text is inspector boilerplate (`§ 27-2031 ... PROVIDE HOT WATER`). Rewrite the tenant's words into that register before searching. A cosine distance above ~0.85 is weak corroboration.
- Aggregate `court_eviction_filings` by tract before any join, or rows inflate 4x.
- Keep GEOIDs as `STRING` (11 characters).
- `audit_*` may only be used in the Equity Audit. Keep it out of prompts, ranking and embeddings.
- Only 38 of 168 tracts have an open residential 311 case. The rest are silent, and that is a finding, not a bug.

## Conventions
- Python uses `uv`. ADK runs locally with `adk web`.
- One branch per lane (`data`, `agent`, `frontend`, `story`). Merge to `main` only code that runs.
- Put experiments in a `scratch_<name>` dataset. Announce changes to shared object columns in Discord first.
- To run `load.sh` on macOS you need Homebrew bash 5. Cloud Shell works as is.
