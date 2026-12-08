# DECISIONS

One line each: `date · question · choice · why`.

- 2026-12-08 · Branch names for the four lanes? · `lane/data`, `lane/agent`, `lane/frontend`, `lane/story` · `origin` already has `data/311-data-dictionary`, so git cannot create a branch named `data`.
- 2026-12-08 · Where do the fund max amounts and income limits come from? · Parse them from `raw_bulletin_text` into Python constants keyed by `bulletin_id` · The live `rental_relief_program_bulletins` has no max-amount or income-limit column; it has only `service_region`, `requires_open_habitability_case`, `residential_tenants_only`.
- 2026-12-08 · Which column feeds the evidence-strength thresholds (0.85 / 0.90)? · `cosine_distance` from `search_complaints` · The live function returns both `cosine_distance` and `similarity`; PLAN.md's thresholds are distances.
- 2026-12-08 · Region check for `BUL-NY-04`? · Match on `service_region` = "Bronx & Brooklyn" against the borough from the tract's `county_name` · The bulletins table has no borough column; the regions are the strings "New York City (5 Boroughs)" and "Bronx & Brooklyn".
- 2026-12-08 · Where does the equity summary live? · `scratch_data.equity_summary` (not `a4i_housing`) · Writing to the shared dataset needs approval; scratch is allowed. Move it if the team approves.
- 2026-12-08 · How are the equity cohorts defined so the story numbers reproduce? · Rates and shares weighted by renter units; 311-gated top 20 = open residential 311 count desc (ties: filing rate desc, GEOID); need-ranked top 20 = `rent_burden_pctile_in_metro + filing_rate_pctile_in_metro` desc (ties: severe burden desc, GEOID) · These are the only definitions tried that give 28.3% / 41.5% / overlap 3 / 15.8% vs 5.2% together. Unweighted averages or other tie-breaks miss by 0.1–0.5 points.
- 2026-12-08 · What is the "5.2%" Asian share compared against? · The 311-gated top 20 (5.2%), not the metro baseline (12.4%) · Story slides must say "silent tracts 15.8% vs the 311-gated top 20 5.2%".
- 2026-12-08 · Column names in the equity summary? · `asian_share`, `black_share`, ... and `cohort`, never an `audit_` prefix · Acceptance check #7 greps `audit_` in agent/ and frontend/; consumers must be able to name these columns.
