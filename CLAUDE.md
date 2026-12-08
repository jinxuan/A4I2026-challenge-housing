# CLAUDE.md

Team repo for the Agents for Impact 2026 housing challenge (NYC, Dec 8). We are building **Monday Navigator**: an agent for the **legal-aid paralegal**, not the tenant. The paralegal enters a family's story and papers, and the agent returns a brief that an attorney can review that night.

- What we build, in what order, and by when: `PLAN.md`.
- The challenge rules and how we are scored: `README.md`.
- A decision you make while building goes in `DECISIONS.md`, one line each: `date · question · choice · why`.

This file holds the rules that are always true. `PLAN.md` holds the work.

## GCP
- Project `qwiklabs-gcp-00-a2d013133036`, location `US`, dataset `a4i_housing`, metro **New York**. The whole team shares the project as Owner.
- Vertex connection `us.a4i-vertex`. The embedding model is `gemini-embedding-2` (3072 dims).
- Check columns with `bq show --schema a4i_housing.<name>`. If the live table and a doc disagree, the live table is right.

## Live objects
| Object | What it is |
|---|---|
| `municipal_311_housing_complaints` | 165 open HPD violations (real) and 9 `DECOY-NEWY-*` rows |
| `acs_tract_housing_tenure` | 168 tracts of real ACS data, including `audit_*` columns and `tract_geom` |
| `court_eviction_filings` | 4 quarters per tract, **modeled** |
| `rental_relief_program_bulletins` | 4 funds, `BUL-NY-01..04` |
| `municipal_housing_ordinance_statutes` | 3 statutes, `STAT-NY-01..03` |
| `complaints_embedded` → `complaints_scored` | complaint narratives with vectors, plus `eligible` and `exclusion_reason` |
| `search_complaints(query)` | table function: the top 20 by cosine distance, with `eligible`, `exclusion_reason` and `similarity` |
| `tract_context` | view: one row per tract, filings aggregated, percentiles and `silent_distress_flag`. No `audit_*` columns. |

## Fund rules (from the bulletin rows)
| Fund | Needs an open case | Income limit | Region | Max |
|---|---|---|---|---|
| `BUL-NY-01` One Shot Deal | no | ≤200% FPL | 5 boroughs | $15,000 |
| `BUL-NY-02` Right to Counsel / Spiegel | **yes** | ≤200% FPL | 5 boroughs | $4,000 |
| `BUL-NY-03` CityFHEPS arrears | no | ≤200% FPL, and a 14-day rent demand or a Housing Court index number | 5 boroughs | $18,000 |
| `BUL-NY-04` Emergency Repair / Escrow | **yes** | none stated | **Bronx and Brooklyn only** | $5,500 |

All 4 funds are for residential tenants only. The table is derived: when it disagrees with `raw_bulletin_text`, the bulletin text is right.

## Data gotchas
- **Never run `scripts/load.sh`.** It replaces the whole dataset for everyone. Someone already reset it to San Francisco once.
- Decide eligibility from `eligible` (Residential, `closed_date IS NULL`, status `Open*`), not from the `DECOY-` prefix.
- Decoys are written like tenant speech, so they rank **first** on plain-language queries. The eligibility filter is what removes them.
- Embed queries with `gemini-embedding-2`. Other models give noise against the stored vectors, around 0.97 distance.
- `VECTOR_SEARCH` uses Euclidean distance unless you pass `distance_type => 'COSINE'`. It does not accept views, and `top_k` runs before any outer `WHERE`.
- Real 311 text is inspector boilerplate, like `§ 27-2031 ... PROVIDE HOT WATER`. Rewrite the tenant's words into that register before searching. Good rewrites reach a distance of about 0.45–0.55. Above about 0.85 is weak corroboration; say so.
- Aggregate `court_eviction_filings` by tract before any join, or the rows inflate 4x.
- Keep GEOIDs as 11-character `STRING`s.
- 130 of 168 tracts have no open residential 311 case. These silent tracts are a finding, not a bug.

## Invariants (every lane, every commit)
- Evidence cites only rows with `eligible = true`, each with its `request_id`. Every statute carries its `statute_section_id`, and every fund its `bulletin_id`.
- Fund status, screening, evidence strength and ranking are decided in Python, never by the model.
- Every brief says what it cannot prove: records are block-level, not unit-level; eviction numbers are modeled; facts from the intake are the tenant's account.
- `audit_*` is used only by the Equity Audit SQL. It never reaches prompts, tools, ranking, embeddings or the front end. The agent may read only the precomputed equity summary.
- No tenant names, unit numbers or landlord names are stored, logged or output. Uploaded files and audio are read in memory, the facts are extracted and redacted, and the raw input is dropped. The memo says "the tenant".
- The tool serves the paralegal. It produces nothing addressed to the tenant, and it never says "you have a case" or "you have no case".

## Rules for the agent we ship (anti-hallucination)
These go into the ADK agent's instruction (`agent/prompts/instruction.md`). Code enforces them as well: `assemble_brief` drops any ID that is not in a tool result, and a test checks that every ID in `memo_markdown` appears in the brief.

1. Every fact comes from one of two sources: a **tool result in this conversation**, or **the intake** (what the paralegal typed, the transcript, or an uploaded document). Label intake facts as such ("per the notice", "per the tenant's account").
2. Don't use background knowledge about housing law, NYC programs, agencies, landlords, buildings or neighborhoods as fact. Language skill is allowed: rewriting the tenant's words into inspector register, and drafting the memo and the 311 request.
3. Never invent, estimate or fill in a value. No placeholder IDs, guessed URLs or approximate numbers. In prose, a missing value is written "Not found in the data". In the JSON, it is `null` or empty.
4. Cite inline with the exact identifier: `request_id` for 311 records, `code_citation` for statutes, `bulletin_id` and `program_name` for funds, `census_tract_geoid` for tract figures. If you can't cite it, don't state it.
5. Summarize statutes and funds only from `raw_statute_text` and `raw_bulletin_text`. Add no conditions, deadlines, amounts or protections that the text doesn't contain.
6. Fund status comes from `assemble_brief`. Explain it, but never change it.
7. When a search finds nothing, say it plainly: "No open residential 311 complaint matches this block." Don't soften it, and don't substitute records from elsewhere.
8. When a tool errors or times out, say which lookup failed. Never answer as if it had succeeded.
9. A 311 record shows conditions reported on the block, not in the tenant's unit. Say so.
10. Eviction filing counts are always called "modeled". They are not this family's case.
11. `silent_distress_flag` and `evidence_strength = none` are reasons to look harder, not proof that a hazard exists or doesn't exist.
12. Every excluded record is named, with its `exclusion_reason`.
13. If a question needs data we don't have (landlord history, transit, predicting the outcome), say "I don't have data for that" and name what would be needed.
14. If the block, hazard or hearing date is unclear, ask one short question before calling tools.
15. Never file, submit or send anything. Drafts are labelled "DRAFT for paralegal review".
16. Before answering, check that every number, citation and ID appears in a tool result or the intake. A short answer with its gaps marked beats a complete answer with one invented detail.

## Working here
- Use `uv` for Python. Run ADK locally with `adk web` from `agent/`.
- One branch per lane (`data`, `agent`, `frontend`, `story`). Merge to `main` only code that runs.
- Put experiments in a `scratch_<name>` dataset. Announce any change to a shared object's columns in Discord first.
- Don't edit a test after it is committed. Fix the code, or ask.
- Keep secrets in `.env`, which git ignores. Never commit them.
- Stop and ask before changing the Brief contract or a shared table, adding a data source (licence must be public domain, CC0 or municipal open data, with no individual-level PII), or touching tenant identity.
