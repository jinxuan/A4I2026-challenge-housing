"""Monday Navigator: ADK coordinator agent.

Tools: extract_intake and rewrite_for_search (Python), the MCP Toolbox tools (search_block_evidence,
get_tract_context, list_blocks, get_equity_summary) and assemble_brief (Python). Toolbox results are
captured into session state by after_tool_callback, so assemble_brief reads tool results, not model text.
The finished Brief JSON is written to session state key "brief".
"""
from __future__ import annotations

import json
import logging
import os
import sys
import time
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

AGENT_DIR = next(p for p in Path(__file__).resolve().parents if (p / "prompts" / "instruction.md").exists())
if str(AGENT_DIR) not in sys.path:
    sys.path.insert(0, str(AGENT_DIR))

os.environ.setdefault("GOOGLE_GENAI_USE_VERTEXAI", "TRUE")
os.environ.setdefault("GOOGLE_CLOUD_PROJECT", "qwiklabs-gcp-00-a2d013133036")
os.environ.setdefault("GOOGLE_CLOUD_LOCATION", "us-central1")

from google.adk.agents import Agent  # noqa: E402
from google.adk.tools.tool_context import ToolContext  # noqa: E402

import assemble as asm  # noqa: E402
from reference import BLOCK_TRACTS  # noqa: E402
from intake import normalize_block, normalize_intake, redact  # noqa: E402
from intake import rewrite_for_search as _rewrite  # noqa: E402

log = logging.getLogger("monday_navigator")
MODEL = os.environ.get("NAVIGATOR_MODEL", "gemini-2.5-flash")
TOOLBOX_URL = os.environ.get("TOOLBOX_URL", "").rstrip("/")
DATA_TOOLS = {"search_block_evidence", "get_tract_context", "list_blocks", "get_equity_summary"}
NY = ZoneInfo("America/New_York")


# ---------- Python tools ----------

def extract_intake(summary: str, block_address: str = "", census_tract_geoid: str = "", borough: str = "",
                   hearing_at: str = "", notice_type: str = "", notice_served_on: str = "",
                   notice_days_given: int = -1, rent_owed_usd: float = -1, hazards: list[str] | None = None,
                   children: int = -1, income_band: str = "unknown", residential: bool = True,
                   search_without_block: bool = False, tool_context: ToolContext = None) -> dict:
    """Normalize and redact the facts extracted from the intake (notes, transcript or document).

    Args:
      summary: One or two sentences of the tenant's situation, with no names, unit numbers or landlord names.
      block_address: Block like '2700 Block Decatur Avenue', or '' if unknown.
      census_tract_geoid: 11-digit census tract GEOID, or '' if unknown.
      borough: Bronx, Brooklyn, Manhattan, Queens or Staten Island, or '' if unknown.
      hearing_at: Hearing date-time in ISO 8601 (America/New_York), or '' if none.
      notice_type: rent_demand, petition, other, or ''.
      notice_served_on: ISO date the notice was served, or ''.
      notice_days_given: Days the notice gives, or -1 if not stated.
      rent_owed_usd: Rent owed per the notice, or -1 if not stated.
      hazards: The tenant's words for each condition reported.
      children: Number of children in the home, or -1 if not stated.
      income_band: le_200_fpl, gt_200_fpl or unknown.
      residential: False for a commercial tenancy (shop, office, warehouse); otherwise True.
      search_without_block: True only if the paralegal explicitly said to search without a block or tract.
    """
    st = tool_context.state
    # Same case, later turn: carry over the earlier brief's facts so a follow-up can only add to them.
    # Hazards are unioned, so the earlier search queries are re-run and evidence strength cannot drop.
    prior = (st.get("brief") or {}).get("intake") or {}
    same_place = prior and (not (block_address or census_tract_geoid)
                            or normalize_block(block_address) == prior.get("block_address")
                            or (census_tract_geoid or "") == (prior.get("census_tract_geoid") or ""))
    if same_place:
        block_address = block_address or prior.get("block_address") or ""
        census_tract_geoid = census_tract_geoid or prior.get("census_tract_geoid") or ""
        borough = borough or prior.get("borough") or ""
        hearing_at = hearing_at or prior.get("hearing_at") or ""
        pn, ph = prior.get("notice") or {}, prior.get("household") or {}
        notice_type = notice_type or pn.get("type") or ""
        notice_served_on = notice_served_on or pn.get("served_on") or ""
        if notice_days_given is None or notice_days_given < 0:
            notice_days_given = pn.get("days_given") if pn.get("days_given") is not None else -1
        if rent_owed_usd is None or rent_owed_usd < 0:
            rent_owed_usd = pn.get("rent_owed_usd") if pn.get("rent_owed_usd") is not None else -1
        if children is None or children < 0:
            children = ph.get("children") if ph.get("children") is not None else -1
        if income_band == "unknown":
            income_band = ph.get("income_band") or "unknown"
        if ph.get("residential") is False:
            residential = False
        hazards = list(dict.fromkeys((hazards or []) + list(prior.get("hazards") or [])))
        summary = summary or prior.get("summary") or ""
    if not (block_address or census_tract_geoid) and not search_without_block:
        # Agent rule 14, enforced in code: ask one short question before any lookup.
        return {"ask": "Which block is the building on? (Or say to search without a block.)"}
    if search_without_block and not (block_address or census_tract_geoid) and not hazards:
        return {"ask": "Which conditions should I search for? (Include the ones from the earlier message.)"}
    t0 = time.time()
    raw = {
        "summary": summary, "block_address": block_address, "census_tract_geoid": census_tract_geoid,
        "borough": borough, "hearing_at": hearing_at,
        "notice": {"type": notice_type or None, "served_on": notice_served_on or None,
                   "days_given": None if notice_days_given is None or notice_days_given < 0 else notice_days_given,
                   "rent_owed_usd": None if rent_owed_usd is None or rent_owed_usd < 0 else rent_owed_usd},
        "hazards": hazards or [],
        "household": {"children": None if children is None or children < 0 else children,
                      "income_band": income_band, "residential": residential},
    }
    _, redaction_log = redact(f"{summary} {block_address}")
    ix = normalize_intake(raw)
    rw = _rewrite(hazards or []) if hazards else {"query": "", "hazard_tags": []}
    # Per-turn scratch lives in temp: keys (never persisted). Each tool call writes its own key so parallel
    # Toolbox calls cannot overwrite each other; _collect() merges them.
    st["temp:intake"] = ix
    st["temp:intake"] = _resolved_intake(st, [])
    ix = st["temp:intake"]
    _put_trace(st, {"step": "extract_intake", "status": "done",
                    "why": "facts extracted and redacted" + (f" ({'; '.join(redaction_log)})" if redaction_log else ""),
                    "ms": int((time.time() - t0) * 1000)}, "0a")
    _put_trace(st, {"step": "rewrite_for_search", "status": "done" if rw["query"] else "skipped",
                    "why": rw["query"][:160] or "no hazards reported", "ms": 0}, "0b")
    st["temp:queries"] = list(dict.fromkeys(q for q in (rw["query"], "; ".join(hazards or [])) if q))
    _publish_partial(st, "running")
    missing = [k for k, v in (("block or tract", block_address or census_tract_geoid),
                              ("hearing date", hearing_at)) if not v]
    return {"intake": ix, "hazard_tags": rw["hazard_tags"], "missing": missing, "next_calls": _next_calls(st)}


def _put_trace(st, entry: dict, cid: str) -> None:
    st[f"temp:tr:{time.time():.6f}:{cid}"] = entry


def _collect(st) -> tuple[list, dict | None, dict | None, list]:
    d = st.to_dict()
    rows, tract, equity, trace = [], None, None, []
    for k in sorted(d):
        v = d[k]
        if k.startswith("temp:res:search_block_evidence:"):
            rows += v or []
        elif k.startswith("temp:res:list_blocks:"):
            pass
        elif k.startswith("temp:res:get_tract_context:") and v:
            tract = v[0]
        elif k.startswith("temp:res:get_equity_summary:"):
            equity = _equity_from_rows(v) or equity
        elif k.startswith("temp:tr:"):
            trace.append(v)
    return rows, tract, equity, trace


def _attempted(st, name: str) -> bool:
    return any(k.startswith(f"temp:done:{name}:") for k in st.to_dict())


def _resolved_intake(st, rows) -> dict:
    """The intake with its tract filled in from the data when only a block was given."""
    ix = dict(st["temp:intake"])
    block = ix.get("block_address")
    if ix.get("census_tract_geoid") or not block:
        return ix
    nb = asm.norm_block(block)
    cands = list(rows) + [{"block_address": k, "census_tract_geoid": v} for k, v in BLOCK_TRACTS.items()]
    for k, v in st.to_dict().items():
        if k.startswith("temp:res:list_blocks:"):
            cands += v or []
    geoid = next((asm.normalize_geoid(r.get("census_tract_geoid")) for r in cands
                  if r.get("census_tract_geoid") and asm.norm_block(r.get("block_address")) == nb), None)
    if geoid:
        ix["census_tract_geoid"] = geoid
        ix["borough"] = asm.normalize_borough(ix.get("borough"), geoid)
    return ix


def _next_calls(st) -> list[dict]:
    """Lookups the brief still needs, decided in code (not left to the model)."""
    if not st.get("temp:intake"):
        return []
    rows, tract, equity, _ = _collect(st)
    ix = _resolved_intake(st, rows)
    geoid, block = ix.get("census_tract_geoid") or "", ix.get("block_address") or ""
    queries = st.get("temp:queries") or []
    calls = []
    if queries and not _attempted(st, "search_block_evidence"):
        calls += [{"tool": "search_block_evidence",
                   "args": {"query": q, "census_tract_geoid": geoid, "block_address": block}} for q in queries]
    if not geoid and block and not queries and not _attempted(st, "list_blocks"):
        calls.append({"tool": "list_blocks", "args": {}})
    if geoid and tract is None and not _attempted(st, "get_tract_context"):
        calls.append({"tool": "get_tract_context", "args": {"census_tract_geoid": geoid}})
    if equity is None and not _attempted(st, "get_equity_summary"):
        calls.append({"tool": "get_equity_summary", "args": {}})
    return calls


def _publish_partial(st, status: str) -> None:
    """Stream: write a partial Brief to the single `brief` state key after each step (rules still in Python).
    Never runs after the final brief of this turn is written, so the stored brief stays final."""
    if not st.get("temp:intake") or st.get("temp:final"):
        return
    rows, tract, equity, trace = _collect(st)
    if status == "running":
        trace.append({"step": "assemble_brief", "status": "running", "why": "waiting for data lookups", "ms": 0})
    try:
        b = asm.assemble_brief(_resolved_intake(st, rows), rows, tract, equity=equity, trace=trace)
        d = b.model_dump(mode="json")
        d["trace"] = trace  # partial: only the steps that have run
        st["brief"] = d
    except Exception as e:  # a partial brief must never break the run
        log.warning("partial brief failed: %s", e)


def rewrite_for_search(hazards: list[str]) -> dict:
    """Rewrite the tenant's words for each condition into HPD inspector register for vector search.

    Args:
      hazards: The tenant's words for each condition.
    """
    return _rewrite(hazards)


def _equity_from_rows(rows) -> dict | None:
    if not rows:
        return None
    by = {r.get("cohort"): r for r in rows}
    try:
        return {"silent_distress_tracts": int(by["silent_distress"]["tract_count"]),
                "gated_top20_severe_burden": float(by["gated_311_top20"]["severe_rent_burden_rate"]),
                "need_top20_severe_burden": float(by["need_ranked_top20"]["severe_rent_burden_rate"]),
                "top20_overlap": int(by["gated_311_top20"]["overlap_with_need_top20"])}
    except (KeyError, TypeError, ValueError):
        return None


BRIEF_SECTIONS = ("intake", "screening", "evidence", "excluded", "evidence_strength", "statutes", "funds",
                  "next_steps", "attorney_options", "tract", "equity_note", "fallback", "evidence_boundary",
                  "memo_markdown")


def get_brief(sections: list[str], tool_context: ToolContext) -> dict:
    """Read sections of the Tenant Stabilization Brief already saved in this session. Use it to answer
    follow-up questions about the same case (evidence, statutes, funds, tract, memo) without re-searching.

    Args:
      sections: Any of intake, screening, evidence, excluded, evidence_strength, statutes, funds, next_steps,
        attorney_options, tract, equity_note, fallback, evidence_boundary, memo_markdown.
    """
    b = tool_context.state.get("brief")
    if not b:
        return {"error": "No brief in this session yet. Run the intake first."}
    out = {k: b.get(k) for k in sections if k in BRIEF_SECTIONS}
    out["evidence_boundary"] = b.get("evidence_boundary")
    return out


def explain_exclusion(description: str, tool_context: ToolContext) -> dict:
    """Explain why a record the paralegal describes (e.g. "that boiler shutdown complaint") was excluded
    from the evidence. Matches the description semantically against this case's excluded records and returns
    each match's exclusion_reason from the data.

    Args:
      description: The paralegal's words for the record.
    """
    st = tool_context.state
    b = st.get("brief")
    if not b:
        return {"error": "No brief in this session yet. Run the intake first."}
    excluded = {x["request_id"]: x for x in b.get("excluded") or []}
    rows, _, _, _ = _collect(st)
    if not _attempted(st, "search_block_evidence"):
        ix = b.get("intake") or {}
        return {"status": "lookups_missing", "next_calls": [{"tool": "search_block_evidence", "args": {
            "query": description, "census_tract_geoid": ix.get("census_tract_geoid") or "",
            "block_address": ix.get("block_address") or ""}}],
                "note": "Make this call, then call explain_exclusion again with the same description."}
    seen, matches = set(), []
    for r in sorted(asm._norm_rows(rows), key=lambda r: r["cosine_distance"] or 9):
        rid = r["request_id"]
        if rid in excluded and rid not in seen:
            seen.add(rid)
            matches.append({"request_id": rid, "exclusion_reason": excluded[rid]["exclusion_reason"],
                            "raw_complaint_type": r.get("raw_complaint_type"),
                            "property_type": r.get("property_type"), "inspection_status": r.get("inspection_status"),
                            "closed_date": r.get("closed_date"),
                            "narrative_excerpt": (r.get("complaint_narrative") or "")[:160],
                            "distance_to_description": r["cosine_distance"]})
    if not matches:
        return {"matches": [], "note": "No record in this brief's excluded list matches that description."}
    return {"matches": matches[:3], "note": "Closest first. Cite request_id and exclusion_reason exactly."}


def assemble_brief(tool_context: ToolContext) -> dict:
    """Apply screening, fund rules, evidence strength, ranking and the grounding check to the tool results
    in this session, and save the Tenant Stabilization Brief. Call after the data lookups."""
    st = tool_context.state
    if not st.get("temp:intake"):
        return {"error": "extract_intake has not run in this session"}
    calls = _next_calls(st)
    if calls:
        return {"status": "lookups_missing", "next_calls": calls,
                "note": "Make these calls (in parallel), then call assemble_brief again."}
    rows, tract, equity, trace = _collect(st)
    b = asm.assemble_brief(_resolved_intake(st, rows), rows, tract, equity=equity, trace=trace)
    st["brief"] = b.model_dump(mode="json")
    st["temp:final"] = True
    return {
        "evidence_strength": b.evidence_strength.model_dump(),
        "evidence": [{"request_id": e.request_id, "block_address": e.block_address,
                      "raw_complaint_type": e.raw_complaint_type, "same_block": e.same_block, "weak": e.weak}
                     for e in b.evidence],
        "excluded": [{"request_id": x.request_id, "exclusion_reason": x.exclusion_reason} for x in b.excluded],
        "statutes": [{"statute_section_id": s.statute_section_id, "code_citation": s.code_citation,
                      "applies_because": s.applies_because} for s in b.statutes],
        "funds": [{"rank": f.rank, "bulletin_id": f.bulletin_id, "program_name": f.program_name,
                   "status": f.status, "why": f.why} for f in b.funds],
        "fallback_needed": b.fallback.needed,
        "attorney_options": b.attorney_options,
        "equity_note": b.equity_note,
        "evidence_boundary": b.evidence_boundary,
    }


# ---------- data tools: Toolbox (deployed) or local BigQuery stand-in ----------

if TOOLBOX_URL:
    from google.adk.tools.toolbox_toolset import ToolboxToolset

    data_tools = [ToolboxToolset(server_url=TOOLBOX_URL, toolset_name="monday_navigator")]
else:
    import bq_local

    def search_block_evidence(query: str, census_tract_geoid: str = "", block_address: str = "") -> list[dict]:
        """Semantic search (AI.EMBED + VECTOR_SEARCH) over 311/HPD complaint narratives: metro top 20 plus
        the top 20 inside the tract.

        Args:
          query: Inspector-register search string from extract_intake.
          census_tract_geoid: 11-digit GEOID, or ''.
          block_address: Block like '2700 Block Decatur Avenue', or ''.
        """
        return bq_local.run_tool("search_block_evidence", query=query, census_tract_geoid=census_tract_geoid or "",
                                 block_address=block_address or "")

    def get_tract_context(census_tract_geoid: str) -> list[dict]:
        """Tract context for an 11-digit census tract GEOID.

        Args:
          census_tract_geoid: 11-digit GEOID.
        """
        return bq_local.run_tool("get_tract_context", census_tract_geoid=census_tract_geoid)

    def list_blocks() -> list[dict]:
        """Every real block in the 311 data with its census tract GEOID."""
        return bq_local.run_tool("list_blocks")

    def get_equity_summary() -> list[dict]:
        """Precomputed Equity Audit summary (four cohorts)."""
        return bq_local.run_tool("get_equity_summary")

    data_tools = [search_block_evidence, get_tract_context, list_blocks, get_equity_summary]


# ---------- callbacks: capture tool results into state, keep the model's context small ----------

def _before_tool(tool, args, tool_context):
    tool_context.state[f"temp:_t0_{tool.name}"] = time.time()
    return None


def _rows(resp):
    if isinstance(resp, dict) and "result" in resp:
        resp = resp["result"]
    if isinstance(resp, str):
        try:
            resp = json.loads(resp)
        except json.JSONDecodeError:
            return None
    if isinstance(resp, dict):
        resp = [resp]
    return resp if isinstance(resp, list) else None


def _after_tool(tool, args, tool_context, tool_response):
    name = tool.name
    if name not in DATA_TOOLS:
        return None
    st = tool_context.state
    cid = getattr(tool_context, "function_call_id", None) or f"{time.time():.6f}"
    ms = int((time.time() - st.get(f"temp:_t0_{name}", time.time())) * 1000)
    st[f"temp:done:{name}:{cid}"] = True
    rows = _rows(tool_response)
    if rows is None:
        _put_trace(st, {"step": name, "status": "skipped",
                        "why": "lookup failed or returned an unreadable result", "ms": ms}, cid)
        return None
    _put_trace(st, {"step": name, "status": "done", "why": f"{len(rows)} rows", "ms": ms}, cid)
    st[f"temp:res:{name}:{cid}"] = rows
    if name in ("search_block_evidence", "get_tract_context"):
        _publish_partial(st, "running")
    if name == "search_block_evidence":
        return {"rows_returned": len(rows), "note": "rows saved for assemble_brief",
                "top": [{k: r.get(k) for k in ("scope", "request_id", "block_address", "cosine_distance",
                                                "eligible", "exclusion_reason")} for r in rows[:12]]}
    if name == "get_tract_context":
        return {"tract": rows[0]} if rows else {"tract": None, "note": "tract not found in tract_context"}
    if name == "list_blocks":
        nb = asm.norm_block((st.get("temp:intake") or {}).get("block_address"))
        hits = [r for r in rows if nb and asm.norm_block(r.get("block_address")) == nb]
        return {"blocks_in_data": len(rows), "matches_for_intake_block": hits,
                "next_calls": _next_calls(st)}
    return None


def _instruction(ctx) -> str:
    base = (AGENT_DIR / "prompts" / "instruction.md").read_text()
    now = datetime.now(NY)
    return base + f"\n\nToday is {now:%A %Y-%m-%d}, {now:%H:%M} America/New_York."


root_agent = Agent(
    name="monday_navigator",
    model=MODEL,
    description="Turns a paralegal's tenant intake into an attorney-ready Tenant Stabilization Brief.",
    instruction=_instruction,
    tools=[extract_intake, rewrite_for_search, *data_tools, assemble_brief, get_brief, explain_exclusion],
    before_tool_callback=_before_tool,
    after_tool_callback=_after_tool,
)
