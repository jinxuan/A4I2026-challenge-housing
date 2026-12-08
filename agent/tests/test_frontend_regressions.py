"""Regressions found by the frontend lane running A-F through chain.html (2026-12-08).

The frontend's intake text names a block ("the 2700 block of Decatur Avenue") but never a tract
GEOID, and scenario D's second turn is just "Search without a block.".
  1. D turn 2 wrote the brief without calling search_block_evidence.
  2. A/E/F: intake.census_tract_geoid null, get_tract_context never called.
  3. C: the stored final brief kept `assemble_brief: running` as its last trace entry.

Offline tests always run. Live tests use the same harness as test_scenarios.py (local runner, or
AGENT_URL for the deployed agent).
"""
import json
from pathlib import Path

import pytest

from assemble import assemble_brief
from intake import normalize_intake
from test_scenarios import run

DATA = Path(__file__).parent / "data"

FRONTEND = {
    "A": "The tenant says there is mold on the bathroom ceiling and water leaking from the apartment upstairs. "
         "The tenant's child has been coughing for weeks. Address is the 2700 block of Decatur Avenue in the "
         "Bronx. Household income is at or below 200% of the poverty level. Nonpayment hearing is Monday at 9am.",
    "C": "No hot water in the building, and the boiler room is locked. The tenant lives on the 1300 block of St "
         "Nicholas Avenue in Manhattan. Household income is at or below 200% of the poverty level.",
    "E": "The client rents a ground-floor shop on the 2700 block of Decatur Avenue in the Bronx on a commercial "
         "lease. There is a leak from the floor above.",
    "F": "The tenant received a rent demand giving 3 days to pay, in a nonpayment case. The hearing is in 48 "
         "hours. No repair problems. Address is the 2700 block of Decatur Avenue in the Bronx. Household income "
         "is at or below 200% of the poverty level.",
}
GEOID = {"A": "36005040502", "C": "36061026100", "E": "36005040502", "F": "36005040502"}


# ---------- offline ----------

def test_block_of_phrase_is_canonicalized():
    ix = normalize_intake({"block_address": "2700 block of Decatur Ave"})
    assert ix["block_address"] == "2700 Block Decatur Avenue"


def test_assemble_infers_tract_from_same_block_rows():
    rows = json.loads((DATA / "search_a.json").read_text())
    ix = normalize_intake({"summary": "x", "block_address": "2700 block of Decatur Avenue", "borough": "Bronx",
                           "hazards": ["mold", "leak"],
                           "household": {"income_band": "le_200_fpl", "residential": True},
                           "notice": {"type": "petition"}})
    b = assemble_brief(ix, rows, None)
    assert b.intake.census_tract_geoid == "36005040502"
    assert b.evidence_strength.level == "strong"
    assert "NYC-19350315" in {e.request_id for e in b.evidence}


# ---------- live ----------

@pytest.fixture(scope="module")
def live():
    return {}


def get(live, key):
    if key not in live:
        live[key] = run([FRONTEND[key]]) if key in FRONTEND else run(
            ["Emergency boiler shutdown, ceiling leak.", "Search without a block."])
    return live[key]


def _final(b):
    return [t for t in b["trace"] if t["status"] == "running"] == [] and b["trace"][-1]["step"] == "assemble_brief"


@pytest.mark.parametrize("key", ["A", "C", "E", "F"])
def test_tract_resolved_from_block(live, key):
    b = get(live, key)["brief"]
    assert b, "no brief produced"
    assert b["intake"]["census_tract_geoid"] == GEOID[key]
    assert b["tract"]["annual_filings_modeled"] is not None, "get_tract_context result missing"
    assert "get_tract_context" in [t["step"] for t in b["trace"]]


@pytest.mark.parametrize("key", ["A", "C", "E", "F", "D"])
def test_stored_brief_is_final(live, key):
    b = get(live, key)["brief"]
    assert b and _final(b), [(t["step"], t["status"]) for t in (b or {}).get("trace", [])]


def test_frontend_a_evidence(live):
    b = get(live, "A")["brief"]
    assert "NYC-19350315" in {e["request_id"] for e in b["evidence"]}
    assert b["evidence_strength"]["level"] == "strong"


def test_d_forced_search_runs_and_throws_back_decoys(live):
    r = get(live, "D")
    b = r["brief"]
    assert b, "forced search produced no brief"
    assert "search_block_evidence" in [t["step"] for t in b["trace"]]
    assert any(x["request_id"].startswith("DECOY-") for x in b["excluded"])
    assert not any(e["request_id"].startswith("DECOY-") for e in b["evidence"])
