# DECISIONS

`date · question · choice · why`

- 2026-12-08 · Which distance scale do the 0.85 / 0.90 strength thresholds use? · The `cosine_distance` column of `search_complaints`, which is really EUCLIDEAN (VECTOR_SEARCH default; unit vectors, so euclid = sqrt(2·cosine)). The agent's tract-scoped search uses the same default metric. · The thresholds and CLAUDE.md's "0.45–0.55 good" were calibrated on that column; mixing metrics would make every record "strong".
- 2026-12-08 · How does the evidence search reach the tenant's block when `search_complaints` returns only a metro-wide top 20? · `mcp/search_block_evidence.sql` returns the metro top 20 (scope=`metro`) UNION the top 20 inside the tract (VECTOR_SEARCH over a filtered subquery, scope=`tract`). · `top_k` runs before any outer WHERE, so the metro top 20 can miss the tenant's block; the metro rows keep the decoy throw-back visible.
- 2026-12-08 · Where do eligible records from other tracts go? · `excluded`, with reason "Outside this block and tract". · Agent rule 12: every surfaced record not kept is named with a reason.
- 2026-12-08 · Missing values in the Brief JSON? · Leaf fields are Optional and serialize as `null` (e.g. `best_distance`, `hearing_at`, `max_usd`); key set unchanged. · Agent rule 3: a missing value is null, never a placeholder 0.
- 2026-12-08 · Fund and statute facts at runtime? · `agent/reference.py` is a verbatim snapshot of the 7 live rows; max amounts and the 200% FPL limit are parsed from `raw_bulletin_text` at runtime. · 7 rows, no vector search over them (PLAN); avoids 2 BigQuery round trips per brief.
- 2026-12-08 · Fallback when there is no evidence and no hazard (scenario F)? · `fallback.needed` only when strength is `none` AND the intake reports a hazard. · A drafted 311 complaint with no condition to report would be invented.
- 2026-12-08 · Inspector register for the rewrite and the draft 311? · Phrases copied from real HPD narratives in `complaints_scored`, keyed by hazard tag in `agent/intake.py`. · Agent rule 2: language skill only; no code sections from background knowledge.
- 2026-12-08 · Fund ranking? · Status order eligible → pending_documents → pending_income → ineligible; with hearing ≤72h the order is BUL-NY-02 (court defense), 01, 03, 04; otherwise by max amount. · PLAN: in the 0–3 day window, funds that stop the case fastest first.
- 2026-12-08 · Statutes for a commercial tenancy? · None listed; the brief flags the case for the attorney. · All 3 statute texts and 4 bulletins say "residential".
