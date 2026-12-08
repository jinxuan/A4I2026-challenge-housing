# Initial prompt: Before Monday (NYC)

## What we build
A deployed ADK agent for a **legal-aid paralegal** (the tenant doesn't use it). The paralegal types in the tenant's story and address. The agent returns a **Brief** that fills in as more details come in. It covers:
- open HPD violations on the block that back up the story, plus the near-matches it threw out and why
- the statutes that apply and the relief funds the family can get (eligibility checked in code)
- building and landlord history
- tract context: rent burden, modeled eviction pressure
- a draft memo for the attorney to review tonight

**Persona:** a mother of two on the 2700 block of Decatur Ave in the Bronx. Black mold on the bathroom ceiling, water leaking from upstairs, her son is coughing. Nonpayment hearing Monday at 9am.

## How we stand out
- **Address first.** One address fills in options right away. More detail makes the Brief sharper.
- **Landlord and building history** from NYC Open Data (HPD registrations, the full HPD violations feed).
- **Silent tracts.** 130 of 168 tracts have no 311 record. When there's no evidence, draft the HPD complaint and send the family to funds that don't require an open case.
- **A paralegal workspace, not a chat log.** Intake on the left, the Brief card filling in live on the right, plus an "Excluded & why" panel.

## Constraints
- **Required:** ADK (Python), Gemini, BigQuery `AI.EMBED` + `VECTOR_SEARCH` over 311 narratives, a Google-managed MCP server, at least one team-written tool, deployed on Cloud Run or Agent Runtime.
- Cite only rows where `eligible` is true, always with their IDs.
- Always state the evidence boundary: block-level, not unit-level; eviction numbers are modeled.
- Any new data must be public domain, CC0 or municipal open data. Check the license first.
- Deploy by 2:15 and freeze features at 3:30.

## Not doing
- Vector search over the 4 relief funds and 3 statutes. Pass all 7 rows to Gemini instead.
- Tenant-facing UI, login, or a multi-user case queue.
- Other metros, a vector index, or re-running `load.sh`.
- Storing names or unit numbers. Keep the block and building; drop the rest.
- Using `audit_*` columns outside the Equity Audit.
- Polishing the custom UI before the agent is deployed.
