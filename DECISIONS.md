# DECISIONS

One line each: `date · question · choice · why`.

- 2026-12-08 · Which decoy does the video name? · DECOY-NEWY-05 (closed, abated), with a note to confirm on the recording run · it surfaced #4 for scenario A wording in `search_complaints`; the agent's rewrite may surface a different one
- 2026-12-08 · Equity numbers in story files before the SQL is checked? · Use PLAN.md numbers only, each tagged "to verify against `sql/05_equity_summary.sql`"; `story/check.sh` fails any untagged one · data lane is recomputing them
- 2026-12-08 · Script section headers use an en dash or a hyphen? · Plain hyphen (`## 0:00-0:12`) · `story/check.sh` timing regex is committed and does not match the multibyte en dash; repo rule says don't edit a committed test
- 2026-12-08 · How to word the Asian-share comparison? · "15.8% in silent tracts vs 5.2% in the 311-gated top 20" · `scratch_data.equity_summary` shows 5.2% is the gated top 20 (metro baseline is 12.35%), so "silent vs other tracts" would misstate it
