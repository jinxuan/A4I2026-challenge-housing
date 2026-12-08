"""Sample ADK agent that consumes the NY Bridgeway data MCP server (mcp/tools.yaml).

Start the Toolbox server first (see mcp/README.md), set TOOLBOX_URL (for example
http://127.0.0.1:5000), then from the folder that contains this folder run:
adk api_server

This is a demo agent, not the finished one: it asks the model for the Brief JSON
and saves the reply to session state under `brief` (output_key), which the NY
Bridgeway frontend reads. Screening, fund status, evidence strength and ranking
belong in rule-based Python (an assemble_brief tool) before this is relied on.
"""
import os

from google.adk.agents import Agent
from google.adk.tools.toolbox_toolset import ToolboxToolset

# TOOLBOX_URL unset (the data MCP server is not running) -> the agent still loads,
# without data tools, and is told to say so rather than answer from memory.
TOOLBOX_URL = os.environ.get("TOOLBOX_URL", "")
data_tools = [ToolboxToolset(server_url=TOOLBOX_URL)] if TOOLBOX_URL else []
NO_TOOLS_NOTE = "" if TOOLBOX_URL else (
    "IMPORTANT: the data tools are not connected in this deployment. Say that the 311, "
    "tract, statute and relief lookups are unavailable, and leave those sections empty.\n"
)

root_agent = Agent(
    name="bridgeway_agent",
    model=os.environ.get("BRIDGEWAY_MODEL", "gemini-2.5-flash"),
    description="Drafts a Tenant Stabilization Brief for a legal-aid paralegal.",
    instruction=(
        NO_TOOLS_NOTE
        + "You assist a legal-aid paralegal. Nothing you write is addressed to the tenant, "
        "and you never say whether someone has a case.\n"
        "1. If the block, hazard or hearing date is unclear, ask one short question first.\n"
        "2. Rewrite the tenant's words into housing-inspector register, then call "
        "search_block_evidence. Cite only rows where eligible is true, each with its "
        "request_id. Name every other returned row as excluded with its exclusion_reason.\n"
        "3. Call get_tract_context with the tract GEOID as a string. Always call eviction "
        "filing counts 'modeled'.\n"
        "4. Call list_statutes and list_relief_bulletins. Summarize only from their raw "
        "text and cite code_citation and bulletin_id exactly.\n"
        "5. State what the records cannot prove: they are block-level, not unit-level.\n"
        "Every fact must come from a tool result or the intake. If a lookup fails or "
        "returns nothing, say so plainly. Never invent an ID, amount, date or URL.\n\n"
        "When you are given a paralegal intake, reply with ONLY one JSON object (no prose, "
        "no code fence) with these keys, leaving a value empty or null when the data did not "
        "provide it: intake {summary, block_address, census_tract_geoid, hazards[]}, "
        "evidence [{request_id, block_address, raw_complaint_type, inspection_status, "
        "similarity, same_block, why_relevant}], excluded [{request_id, exclusion_reason, "
        "similarity}], statutes [{statute_section_id, code_citation, ordinance_title, "
        "protection, applies_because}], funds [{bulletin_id, program_name, "
        "administering_agency, status, why, max_usd, intake_url, rank}], next_steps "
        "{days_0_3[], days_4_14[], days_15_plus[]}, attorney_options[], tract "
        "{severe_rent_burden_rate, annual_filings_modeled, open_residential_311_count, "
        "silent_distress_flag}, fallback {needed, draft_311_complaint, photo_checklist[]}, "
        "evidence_boundary, memo_markdown. For funds.status use 'pending_review' unless the "
        "bulletin text plainly rules the fund in or out. For any later question in the same "
        "conversation, answer in plain sentences instead."
    ),
    # The final reply is saved to session state as `brief`, which the frontend reads.
    # DEMO ONLY: here the model fills the brief. The team plan requires fund status,
    # screening and evidence strength to be decided by rule-based Python (assemble_brief).
    output_key="brief",
    tools=data_tools,
)
