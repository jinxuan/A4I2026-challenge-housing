"""Sample ADK agent that consumes the NY Bridgeway data MCP server (mcp/tools.yaml).

Start the Toolbox server first (see mcp/README.md), then from the folder that
contains this folder run:  adk api_server

This is wiring, not the finished agent: screening, fund status, evidence
strength and ranking belong in rule-based Python (an assemble_brief tool), and
the agent should write the Brief JSON to session state under the key `brief`,
which the NY Bridgeway frontend reads.
"""
import os

from google.adk.agents import Agent
from google.adk.tools.toolbox_toolset import ToolboxToolset

data_tools = ToolboxToolset(server_url=os.environ.get("TOOLBOX_URL", "http://127.0.0.1:5000"))

root_agent = Agent(
    name="bridgeway_agent",
    model=os.environ.get("BRIDGEWAY_MODEL", "gemini-2.5-flash"),
    description="Drafts a Tenant Stabilization Brief for a legal-aid paralegal.",
    instruction=(
        "You assist a legal-aid paralegal. Nothing you write is addressed to the tenant, "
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
        "returns nothing, say so plainly. Never invent an ID, amount, date or URL."
    ),
    tools=[data_tools],
)
