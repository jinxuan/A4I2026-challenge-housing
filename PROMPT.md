# Build prompt: Monday Navigator (NYC)

Paste this into your coding agent. Project facts and data gotchas are in `CLAUDE.md`.

## What we're building
A tool for the **legal-aid paralegal**, not the tenant.

1. **Start.** A family facing eviction walks into a legal-aid office with a hearing on Monday.
2. **Input.** They tell their story out loud: the landlord's notice, how much rent is owed, what's wrong with the apartment.
3. **Operator.** The paralegal types the story into our agent and answers its follow-up questions.
4. **The agent works in parallel while the paralegal watches:**
   - **Evidence:** facts, a timeline, and city records on the block that back up the story
   - **Law:** the tenant protections that apply, such as habitability and eviction-procedure defenses
   - **Funds:** the emergency rent relief the family qualifies for
5. **Output.** A brief the attorney can review tonight and use in court on Monday.

**Why the paralegal:** Legal judgment stays with a lawyer; AI advising tenants directly risks unauthorized practice of law. The bottleneck is the hours between intake and an attorney-ready file, and that is the part we compress. A paralegal can also judge whether the output is trustworthy, so the tool can be professional rather than simplified.

**In one line:** turn a spoken story into an attorney-ready brief in hours, not days.

## What the paralegal sees
One screen, not a chat log (see Dhwani's mock, 11:27):
- **Left:** the conversation, plus the agent's steps checking off live, and a line saying why it took this path.
- **Center:** a map of NYC tracts showing rent burden, open 311s, and where this tenant sits. Below it, **Kept vs. thrown back**: the records the search found and why each one was dropped.
- **Right:** the brief, building up as the agent works. It shows evidence strength, the law, relief funds ranked, next steps by the hearing clock (0–3 days / 4–14 / 15+), and **what this cannot prove**.
- **Top:** a countdown to the hearing. The **Tenant A / Tenant B** toggle switches between a tenant with a city record and a tenant with none.

**Tenant B matters most.** Most tracts have no open 311 record. Silence isn't safety: when there is no record, the agent drafts the 311 request, routes the family to funds that don't need an open case, and says so plainly.

## Acceptance
- The 4 scenarios in `agent/tests/` pass locally and against the deployed URL: Tenant A (Decatur Ave mold), Tenant B (silent tract), a hot-water case, and a decoy trap.
- No `DECOY-*` row ever appears as evidence; each one shows up under "thrown back" with a reason.
- A full brief takes under 20s on the deployed URL.

## Invariants
- Cite only eligible records, and always with their IDs.
- Fund eligibility is decided in code, not by the model.
- Every brief says what it cannot prove: records are block-level, not unit-level, and eviction numbers are modeled.
- No names or unit numbers, and no `audit_*` columns outside the Equity Audit.

## Required stack
ADK (Python) · Gemini · BigQuery `AI.EMBED` + `VECTOR_SEARCH` · a Google-managed MCP server · at least one tool we wrote · deployed on Cloud Run.

## Non-goals
A tenant-facing app, login, a multi-paralegal queue, other cities, new data sources before the demo works, and UI polish before the agent is deployed.

## Frozen / allowed
- **Frozen:** the brief's JSON shape once agent and front end agree on it, and the live tables in `a4i_housing`.
- **Must not:** change a test to make it pass, add dependencies without a reason in `DECISIONS.md`, or run `scripts/load.sh`.

## When ambiguous
Trust the live table schema first, then `CLAUDE.md`, then this file. Pick the option that keeps the invariants, write one line in `DECISIONS.md`, and keep going.

## Stop and ask me
Before changing the brief's shape or a shared table, adding a data source, or doing anything that touches tenant identity.

## Budget
Deploy by 2:15, freeze at 3:30, and submit by 4:15. If the same step fails 3 times, or 45 minutes pass, stop and report.
