# Monday Navigator: deck outline

Track **⚖️ Today at intake** · Metro **New York** · User: the legal-aid **paralegal**.

Outline only. The pptx / Slides deck gets built after this outline is approved. Judges grade from the deck and the video with no Q&A, so every judging question has a slide (marked **→ Impact / Technical / Rigor / Craft / Bonus**). Equity numbers come from `scratch_data.equity_summary` and are *verified against `sql/05_equity_summary.sql`* (data lane, dcf3871). Run `story/check.sh` after every edit.

---

### 1. Title
- **Monday Navigator**
- ⚖️ Today at intake · New York · 168 census tracts
- "A spoken story and a stack of papers in. An attorney-ready brief out, in under a minute."
- Team names, repo link, deployed URL (fill in at submission; no placeholder links in the final deck).

### 2. Thursday, 3:40pm → Impact
- A family at the legal-aid desk: mold, a leak from upstairs, a child coughing. 2700 Block of Decatur Ave, Bronx. Nonpayment hearing Monday 9am.
- The city already has records on the block. The court date is in four days. Nobody has connected the two.
- Families lose in five-minute hallway settlements, where the hazard never comes up.
- What we compress: the hours between intake and an attorney-ready file.

### 3. Who it serves, and why this screen → Impact, Craft
- The user is the **paralegal**. The tenant never touches the screen. Legal judgment stays with the attorney.
- It never tells anyone whether they will win (unauthorized practice of law), and nothing it produces is addressed to the tenant.
- **Why a brief, not a chat box:** the paralegal has to read and check the evidence, not chat with it. Every evidence row has a `request_id`, every exclusion a reason, every fund a `bulletin_id` and the rule that decided it.
- Visual: the brief page screenshot (from the deployed front end, not the mock).

### 4. How it works → Technical
- Flow: intake (typed, recorded, or an uploaded notice) → extract → screen → rewrite to inspector language → evidence ‖ law → funds → brief.
- Stack: **ADK** coordinator · **Gemini** (extraction, rewrite, memo) · **MCP Toolbox** on Cloud Run with our custom SQL tools (`search_block_evidence`, `get_tract_context`, `list_blocks`) · **BigQuery `AI.EMBED` + `VECTOR_SEARCH`** (`gemini-embedding-2`, cosine) · our Python tool **`assemble_brief`** · three Cloud Run services.
- Diagram: one box per step, the decision points in Python highlighted.

### 5. What the model decides, and what code decides → Technical, Rigor
- Code decides: eligibility (`eligible`: residential, open, not closed), fund status from the bulletin rows, screening, evidence strength, ranking.
- The model writes: the inspector-language rewrite, the memo, the drafted 311 complaint, the one-line "why relevant".
- Grounding check: any ID in the model's text that is not in the brief is removed and logged in the trace. A test enforces it.
- Evidence-strength rule shown next to the score: strong = an eligible record on the same block at distance ≤ 0.85.

### 6. Live run: Tenant A, and a decoy thrown back → Technical, Rigor
- Screenshot: the 311 page, kept vs. thrown back.
- A planted decoy (DECOY-NEWY-05 in our test query: closed, abated) ranks near the top on similarity alone. The eligibility filter throws it back with its `exclusion_reason`. *(Confirm the ID from the recording run.)*
- Kept: `NYC-19350315`, open residential, same block → strength **strong**.
- Law: `STAT-NY-02`, `STAT-NY-03`. Funds eligible: `BUL-NY-02`, `BUL-NY-04`, ranked by the hearing clock.

### 7. Tenant B: silence isn't safety → Impact, Bonus
- Queens tract `36081086500`. No heat. Never called 311.
- Evidence: none, and the brief says so. No record is a reason to look harder, not proof of no hazard.
- Fallback (secondary workflow): a drafted 311 / HPD complaint in inspector language, labelled DRAFT for paralegal review, plus a photo checklist.
- Routes to the funds that need no open case: `BUL-NY-01`, `BUL-NY-03`.

### 8. The data, in plain words → Rigor
- **Real:** Census ACS tract data (rent burden, tenure), 168 tracts. NYC HPD / 311 open violations, 165 real rows.
- **Planted:** 9 `DECOY-NEWY-*` rows, written like tenant speech so they rank first.
- **Modeled:** `court_eviction_filings`, quarterly, from county court baselines. Never this family's docket. Always called "modeled".
- Bulletins (4 funds) and statutes (3) come from the dataset's bulletin and statute rows, and every citation carries its ID.

### 9. Rigor: the checks we ran → Rigor
| Check | How | Result |
|---|---|---|
| Real vs. modeled | `data_provenance`; every brief labels filings "modeled" | stated on every brief |
| 4x fan-out guard | `court_eviction_filings` aggregated by tract **before** any join (`tract_context`) | 168 tracts, 45,471 modeled annual filings, no 4x inflation |
| Decoy test | search on plain tenant language, count eligible `DECOY-*` | **0/9** decoys eligible |
| GEOIDs | kept as **11-character** `STRING`s, leading zeros intact | all joins on strings |
| `audit_*` kept out | `audit_*` used only by the Equity Audit SQL; `grep -rn "audit_" agent/ frontend/ mcp/` | no matches |
| Grounding | `tests/test_brief_contract.py`: a memo citing an ID not in the brief fails | to confirm with the agent lane |
- Footnote: each row is an acceptance check in `PLAN.md`; the command is in the repo.

### 10. Equity Audit: who would a 311-first rule miss? → Rigor, Impact
- 45 silent-distress tracts: ~100k renter units (23% of the metro), 34.9% severe rent burden, 0 open residential 311s. *(verified against `sql/05_equity_summary.sql`; source `scratch_data.equity_summary`)*
- Top 20 tracts by open 311s: 28.3% severe burden. Top 20 by need: 41.5%. Overlap: 3 of 20. *(verified against `sql/05_equity_summary.sql`; source `scratch_data.equity_summary`)*
- Asian share: 15.8% in the silent tracts vs 5.2% in the 311-gated top 20. *(verified against `sql/05_equity_summary.sql`; source `scratch_data.equity_summary`)*
- Reading: consistent with under-reporting where language access is thin. Not proof of a cause.
- What we did about it: no evidence never means no help. The brief drafts the 311 and routes to the funds that need no open case. Each brief's equity note comes from this precomputed summary, never from `audit_*` at runtime.
- Source line on the slide: `scratch_data.equity_summary` (ACS shares weighted by renter units; filings modeled).
- Visual: four-row table (metro baseline / 311-gated top 20 / need-ranked top 20 / silent distress) and the tract map with silent tracts outlined, if the map ships.

### 11. What this cannot prove → Rigor
- A 311 record is block-level, not unit-level. It shows conditions reported on the block, not in this family's home.
- Eviction filing numbers are modeled baselines, not this family's case.
- Intake facts are the tenant's account and papers. The attorney verifies them.
- Similarity is not proof: distances above 0.85 are flagged as weak corroboration.
- Nothing is filed, submitted or sent. Every draft is for paralegal review.

### 12. Privacy and safety → Impact, Rigor
- No tenant names, unit numbers or landlord names stored, logged or shown. The brief says "the tenant".
- Uploads and audio are read in memory, facts extracted and redacted, raw input dropped.
- No accounts, no links sent to tenants, no tenant-facing report.

### 13. Range (only what shipped) → Bonus
- Secondary workflow: the 311 complaint drafter for silent blocks (slide 7).
- BYOD, if it ships: NYC Open Data source, licence and why, from `DECISIONS.md`. Drop this bullet if it doesn't ship.
- Real tract shapes on the map, if they ship.

### 14. Close
- "Thursday at 3:40. A brief the attorney can read tonight."
- Repo · Google Skills project · deployed agent URL · video (fill in at submission).
