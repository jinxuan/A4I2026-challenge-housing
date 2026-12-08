# Monday Navigator: video script (≤ 3:00)

Track **⚖️ Today at intake** · Metro **New York** · User: the legal-aid **paralegal**, never the tenant.

How to read this: each section has a time slot, what is **on screen**, and the **voice-over (VO)**. The VO is about 410 words: 2:57 at 140 words a minute, so speak a little brisk (about 150, which gives 2:45) to leave room for on-screen pauses. Every equity number comes from `scratch_data.equity_summary` and is tagged *verified against `sql/05_equity_summary.sql`* (data lane, lane/data dcf3871). The 5.2% Asian share is the 311-gated top 20, not all other tracts: say it that way. Record on the deployed URL, not localhost. Run `story/check.sh` after every edit. (Section headers use a plain hyphen; `check.sh` reads them.)

---

## 0:00-0:12 · Track, metro, user

**Screen:** title card, "Monday Navigator · ⚖️ Today at intake · New York". Then the caseload page with Tenant A and Tenant B.

**VO:** "We built for the Today at intake track, in New York. Our user is the legal-aid paralegal at the intake desk, not the tenant. Legal judgment stays with the attorney."

## 0:12-0:32 · Thursday, 3:40pm

**Screen:** caseload → open Tenant A. The hearing countdown reads Monday 9am.

**VO:** "Thursday, 3:40pm. A family sits down: mold on the bathroom ceiling, a leak from upstairs, a son who keeps coughing. 2700 Block of Decatur Ave, in the Bronx. Nonpayment hearing Monday at 9. Families like this lose in five-minute hallway settlements, when nobody has linked the city's building file to the court date."

## 0:32-1:15 · Live run, and a decoy thrown back

**Screen:** "Play demo intake". The transcript streams. The left sidebar ticks off: extract → screen → rewrite → evidence ‖ law → funds → brief. Zoom on the 311 corroboration page: the kept list, then the "Thrown back" list with its `exclusion_reason`. Overlay, bottom third: *ADK agent · MCP Toolbox on Cloud Run · BigQuery `AI.EMBED` + `VECTOR_SEARCH` · our tool `assemble_brief`*.

**VO:** "The paralegal plays the story in. The agent extracts the block, hearing clock, hazards and income band. Tenants don't talk like inspectors, so it rewrites the story in inspector language and runs a vector search in BigQuery, through our MCP Toolbox.

On similarity alone, a planted decoy, DECOY-NEWY-05, ranks near the top. It's a closed case. The eligibility filter throws it back and says why. Kept: NYC-19350315, an open residential violation on the same block.

Evidence strength comes from a rule in Python, shown next to the score: strong. The law: STAT-NY-02 and STAT-NY-03. Funds are decided in code: BUL-NY-02 and BUL-NY-04 eligible, ranked by the hearing clock."

*(Recording note: the decoy that surfaces depends on the agent's rewrite. In our test query it was DECOY-NEWY-05, "Closed - Abated". Read the ID off the screen on the recording run and fix this line if it differs.)*

## 1:15-1:30 · Why this screen, not a chat box

**Screen:** the brief page, scrolling: evidence with `request_id`s, excluded rows, rule inputs, statute and fund IDs, the trace.

**VO:** "Why a brief and not a chat window? The paralegal has to read and check the evidence, not chat with it. Every row has an ID and every exclusion a reason. Nothing here is addressed to the tenant."

## 1:30-1:55 · Tenant B: silence isn't safety

**Screen:** "Switch case" → Tenant B, Queens tract `36081086500`. Evidence: empty. Strength: none. The fallback panel opens: "DRAFT for paralegal review: 311 / HPD complaint" plus the photo checklist. Funds: BUL-NY-01, BUL-NY-03.

**VO:** "Tenant B, in Queens: no heat, never called 311. The search finds nothing, and the brief says so. No record isn't proof of no hazard; it's a reason to look harder. The agent drafts a 311 complaint for paralegal review and routes to the two funds that need no open case: BUL-NY-01 and BUL-NY-03."

## 1:55-2:30 · Equity Audit

**Screen:** the static Equity Audit page, four rows: metro baseline, 311-gated top 20, need-ranked top 20, silent distress. Footer: *`audit_*` columns are used only in this post-output SQL. They never reach the agent.*

**VO:** "Then we asked who a 311-first rule would miss.

45 silent-distress tracts: about 100k renter units, 23% of the metro, at 34.9% severe rent burden, with 0 open residential 311s. *(verified against `sql/05_equity_summary.sql`; source `scratch_data.equity_summary`)*

The top 20 tracts by open 311s: 28.3% severe burden. The top 20 by need: 41.5%. They share only 3 of 20. *(verified against `sql/05_equity_summary.sql`; source `scratch_data.equity_summary`)*

Silent tracts have a 15.8% Asian share, against 5.2% in the 311-first top 20, consistent with under-reporting where language access is thin. Consistent with, not proof of. *(verified against `sql/05_equity_summary.sql`; source `scratch_data.equity_summary`)*"

## 2:30-2:52 · What it cannot prove

**Screen:** the brief's "What this cannot prove" box, highlighted.

**VO:** "Every brief says what it cannot prove. A 311 record is block-level, not this family's unit. Eviction filing numbers are modeled, not this family's docket. Facts from the intake are the tenant's account, for the attorney to verify. And nothing is filed or sent."

## 2:52-3:00 · Close

**Screen:** "Monday Navigator · a story and a stack of papers in, an attorney-ready brief out."

**VO:** "Thursday at 3:40. A brief the attorney can read tonight."

---

## Before recording: checklist
- [x] Equity numbers verified against `scratch_data.equity_summary` (data lane, dcf3871).
- [ ] The decoy ID in the 0:32 section matches what the live run shows.
- [ ] Scenario A brief on the deployed URL shows `NYC-19350315`, strength `strong`, `STAT-NY-02`, `STAT-NY-03`, `BUL-NY-02` and `BUL-NY-04` eligible.
- [ ] Scenario B brief shows empty evidence, strength `none`, a drafted 311, and only `BUL-NY-01` / `BUL-NY-03` eligible.
- [ ] No tenant names, unit numbers or landlord names on screen (the mock's demo names are gone).
- [ ] Read the VO aloud against a timer once; cut the 1:15 section first if it runs long.
- [ ] `story/check.sh` → PASS.
