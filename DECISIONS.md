# DECISIONS

One line each: `date · question · choice · why`.

- 2026-12-08 · Branch names for the four lanes? · `lane/data`, `lane/agent`, `lane/frontend`, `lane/story` · `origin` already has `data/311-data-dictionary`, so git cannot create a branch named `data`.
- 2026-12-08 · Where do the fund max amounts and income limits come from? · Parse them from `raw_bulletin_text` into Python constants keyed by `bulletin_id` · The live `rental_relief_program_bulletins` has no max-amount or income-limit column; it has only `service_region`, `requires_open_habitability_case`, `residential_tenants_only`.
- 2026-12-08 · Which column feeds the evidence-strength thresholds (0.85 / 0.90)? · `cosine_distance` from `search_complaints` · The live function returns both `cosine_distance` and `similarity`; PLAN.md's thresholds are distances.
- 2026-12-08 · Region check for `BUL-NY-04`? · Match on `service_region` = "Bronx & Brooklyn" against the borough from the tract's `county_name` · The bulletins table has no borough column; the regions are the strings "New York City (5 Boroughs)" and "Bronx & Brooklyn".
