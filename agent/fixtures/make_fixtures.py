"""Build mock Brief fixtures for scenarios A-F from search/tract rows recorded from the live dataset.

Run: cd agent && PYTHONPATH=. uv run python fixtures/make_fixtures.py
The front-end lane builds against these until the agent is deployed. Same code path as the agent
(assemble_brief), so the shape and the rules match what the live agent returns.
"""
import json
from pathlib import Path

from assemble import assemble_brief
from intake import normalize_intake, rewrite_for_search

HERE = Path(__file__).parent
DATA = HERE.parent / "tests" / "data"


def load(name):
    p = DATA / name
    return json.loads(p.read_text()) if p.exists() else None


SCENARIOS = {
    "a": dict(raw={"summary": "Per the tenant's account: mold on the bathroom ceiling and a leak from the apartment "
                              "upstairs; the tenant's son has been coughing. Housing Court petition received.",
                   "block_address": "2700 Block Decatur Avenue, New York, NY", "census_tract_geoid": "36005040502",
                   "borough": "Bronx", "hearing_in_hours": 140, "hearing_at": None,
                   "notice": {"type": "petition"}, "hazards": ["mold", "leak"],
                   "household": {"children": 1, "income_band": "le_200_fpl", "residential": True}},
              search="search_a.json", tract="tract_36005040502.json"),
    "b": dict(raw={"summary": "Per the tenant's account: no heat for two weeks; never called 311. No court papers yet.",
                   "block_address": None, "census_tract_geoid": "36081086500", "borough": "Queens",
                   "hazards": ["no heat"], "household": {"income_band": "le_200_fpl", "residential": True}},
              search="search_b.json", tract="tract_36081086500.json"),
    "c": dict(raw={"summary": "Per the tenant's account: no hot water for ten days; the boiler room is locked. "
                              "Housing Court petition received.",
                   "block_address": "1300 Block St Nicholas Avenue, New York, NY", "census_tract_geoid": "36061026100",
                   "borough": "Manhattan", "hearing_in_hours": 230, "notice": {"type": "petition"},
                   "hazards": ["no hot water", "boiler room locked"],
                   "household": {"income_band": "le_200_fpl", "residential": True}},
              search="search_c.json", tract="tract_36061026100.json"),
    "d": dict(raw={"summary": "Per the paralegal's note: emergency boiler shutdown, ceiling leak. Block not given; "
                              "metro-wide search forced.",
                   "hazards": ["boiler", "leak"], "household": {"income_band": "unknown", "residential": True}},
              search="search_d.json", tract=None),
    "e": dict(raw={"summary": "Per the client's account: ground-floor shop under a commercial lease; water leaking "
                              "through the ceiling onto inventory.",
                   "block_address": "2700 Block Decatur Avenue, New York, NY", "census_tract_geoid": "36005040502",
                   "borough": "Bronx", "hearing_in_hours": 92, "hazards": ["leak"],
                   "household": {"income_band": "unknown", "residential": False}},
              search="search_e.json", tract="tract_36005040502.json"),
    "f": dict(raw={"summary": "Per the notice: 3-day rent notice served 2026-12-05 for $2,400 in a nonpayment case. "
                              "No repair problems reported.",
                   "block_address": "1900 Block Andrews Avenue, New York, NY", "census_tract_geoid": "36005024100",
                   "borough": "Bronx", "hearing_in_hours": 48,
                   "notice": {"type": "rent_demand", "served_on": "2026-12-05", "days_given": 3, "rent_owed_usd": 2400},
                   "hazards": [], "household": {"income_band": "le_200_fpl", "residential": True}},
              search=None, tract="tract_36005024100.json"),
}

if __name__ == "__main__":
    for key, s in SCENARIOS.items():
        ix = normalize_intake(s["raw"])
        trace = [{"step": "extract_intake", "status": "done", "why": "facts extracted and redacted", "ms": 900}]
        if ix["hazards"]:
            rw = rewrite_for_search(ix["hazards"])
            trace.append({"step": "rewrite_for_search", "status": "done", "why": rw["query"][:120], "ms": 5})
            trace.append({"step": "search_block_evidence", "status": "done", "why": "metro top 20 + tract top 20",
                          "ms": 2400})
        else:
            trace.append({"step": "search_block_evidence", "status": "skipped", "why": "no hazards reported", "ms": 0})
        trace.append({"step": "get_tract_context", "status": "done" if s["tract"] else "skipped",
                      "why": "" if s["tract"] else "no tract given", "ms": 800 if s["tract"] else 0})
        b = assemble_brief(ix, load(s["search"]) if s["search"] else [], load(s["tract"]) if s["tract"] else None,
                           trace=trace)
        (HERE / f"scenario_{key}.json").write_text(b.model_dump_json(indent=2) + "\n")
        print(key, b.evidence_strength.level, [(f.bulletin_id, f.status) for f in b.funds])
