"""Offline contract tests for the Tenant Stabilization Brief (acceptance check #3).

No network. Search rows and tract rows in tests/data/ were recorded from the live
a4i_housing objects on 2026-12-08 with mcp/search_block_evidence.sql.

API under test (agent/):
  brief.Brief                       Pydantic contract, matches PLAN.md "Brief JSON contract".
  assemble.assemble_brief(intake, search_rows, tract, equity=None, memo_markdown=None) -> Brief
  assemble.evidence_strength(rows, block_address, census_tract_geoid) -> dict
  assemble.grounding_violations(brief) -> list[str]   IDs cited in text but absent from the brief.
"""
import json
import re
from pathlib import Path

import pytest

from assemble import assemble_brief, evidence_strength, grounding_violations
from brief import Brief

DATA = Path(__file__).parent / "data"
FIXTURES = Path(__file__).parent.parent / "fixtures"

ID_RE = re.compile(r"\b(?:NYC-\d+|DECOY-[A-Z]+-\d+|STAT-NY-\d+|BUL-NY-\d+)\b")


def rows(name):
    return json.loads((DATA / f"search_{name}.json").read_text())


def tract(geoid):
    return json.loads((DATA / f"tract_{geoid}.json").read_text())


def intake(**over):
    base = {
        "summary": "Tenant's account: conditions in the apartment.",
        "block_address": "2700 Block Decatur Avenue, New York, NY",
        "census_tract_geoid": "36005040502",
        "borough": "Bronx",
        "hearing_at": "2026-12-14T09:00:00-05:00",
        "hearing_in_hours": 140,
        "notice": {"type": "petition", "served_on": None, "days_given": None, "rent_owed_usd": None},
        "hazards": ["mold", "leak"],
        "household": {"children": 1, "income_band": "le_200_fpl", "residential": True},
        "urgency": {"score": 0, "reasons": []},
    }
    for k, v in over.items():
        if isinstance(v, dict) and isinstance(base.get(k), dict):
            base[k] = {**base[k], **v}
        else:
            base[k] = v
    return base


def funds(b: Brief):
    return {f.bulletin_id: f for f in b.funds}


def statute_ids(b: Brief):
    return {s.statute_section_id for s in b.statutes}


# ---------- schema ----------

CONTRACT_KEYS = {
    "intake", "screening", "evidence", "excluded", "evidence_strength", "statutes", "funds",
    "next_steps", "attorney_options", "tract", "equity_note", "fallback", "evidence_boundary",
    "memo_markdown", "trace",
}


def test_schema_top_level_keys():
    assert set(Brief.model_json_schema()["properties"]) == CONTRACT_KEYS


def test_schema_nested_keys():
    b = assemble_brief(intake(), rows("a"), tract("36005040502"))
    d = b.model_dump(mode="json")
    assert set(d["intake"]) == {"summary", "block_address", "census_tract_geoid", "borough", "hearing_at",
                                "hearing_in_hours", "notice", "hazards", "household", "urgency"}
    assert set(d["intake"]["notice"]) == {"type", "served_on", "days_given", "rent_owed_usd"}
    assert set(d["intake"]["household"]) == {"children", "income_band", "residential"}
    assert set(d["intake"]["urgency"]) == {"score", "reasons"}
    assert set(d["evidence"][0]) == {"request_id", "block_address", "raw_complaint_type", "inspection_status",
                                     "similarity", "same_block", "weak", "why_relevant"}
    assert set(d["evidence_strength"]) == {"level", "rule", "inputs"}
    assert set(d["evidence_strength"]["inputs"]) == {"eligible_same_block", "eligible_same_tract", "best_distance"}
    assert set(d["statutes"][0]) == {"statute_section_id", "code_citation", "ordinance_title", "protection",
                                     "applies_because"}
    assert set(d["funds"][0]) == {"bulletin_id", "program_name", "administering_agency", "status", "why",
                                  "max_usd", "intake_url", "rank"}
    assert set(d["next_steps"]) == {"days_0_3", "days_4_14", "days_15_plus"}
    assert set(d["tract"]) == {"severe_rent_burden_rate", "rent_burden_pctile_in_metro", "annual_filings_modeled",
                               "open_residential_311_count", "silent_distress_flag", "provenance_note"}
    assert set(d["fallback"]) == {"needed", "draft_311_complaint", "photo_checklist"}
    assert set(d["trace"][0]) == {"step", "status", "why", "ms"}


def test_schema_enums_reject_bad_values():
    d = assemble_brief(intake(), rows("a"), tract("36005040502")).model_dump(mode="json")
    d["funds"][0]["status"] = "maybe"
    with pytest.raises(Exception):
        Brief.model_validate(d)


@pytest.mark.parametrize("name", list("abcdef"))
def test_fixtures_validate_and_are_grounded(name):
    path = FIXTURES / f"scenario_{name}.json"
    b = Brief.model_validate_json(path.read_text())
    assert grounding_violations(b) == []


# ---------- evidence strength (Euclidean scale of search_complaints: 0.85 / 0.90) ----------

def _row(rid, block, geoid, dist, eligible=True):
    return {"scope": "tract", "request_id": rid, "block_address": block, "census_tract_geoid": geoid,
            "property_type": "Residential", "raw_complaint_type": "HPD CLASS B HABITABILITY VIOLATION",
            "inspection_status": "Open - HPD Class Violation", "closed_date": None,
            "cosine_distance": dist, "similarity": round(1 - dist, 4), "eligible": eligible,
            "exclusion_reason": None if eligible else "Excluded: test", "complaint_narrative": "x"}


BLK, TR = "2700 Block Decatur Avenue, New York, NY", "36005040502"


def test_strength_strong_same_block_close():
    s = evidence_strength([_row("NYC-1", BLK, TR, 0.85)], BLK, TR)
    assert s["level"] == "strong"
    assert s["inputs"] == {"eligible_same_block": 1, "eligible_same_tract": 1, "best_distance": 0.85}


def test_strength_moderate_same_block_between_085_090():
    assert evidence_strength([_row("NYC-1", BLK, TR, 0.88)], BLK, TR)["level"] == "moderate"


def test_strength_moderate_tract_only():
    assert evidence_strength([_row("NYC-1", "1 Block Other St, New York, NY", TR, 0.40)], BLK, TR)["level"] == "moderate"


def test_strength_none_when_too_far():
    s = evidence_strength([_row("NYC-1", BLK, TR, 0.91)], BLK, TR)
    assert s["level"] == "none"


def test_strength_none_when_only_ineligible():
    s = evidence_strength([_row("DECOY-NEWY-01", BLK, TR, 0.10, eligible=False)], BLK, TR)
    assert s["level"] == "none"
    assert s["inputs"]["eligible_same_block"] == 0


def test_strength_ignores_other_tracts():
    s = evidence_strength([_row("NYC-1", "1 Block Far St, New York, NY", "36047026100", 0.20)], BLK, TR)
    assert s["level"] == "none"


def test_strength_rule_text_names_thresholds():
    s = evidence_strength([], BLK, TR)
    assert "0.85" in s["rule"] and "0.90" in s["rule"]
    assert s["inputs"]["best_distance"] is None


# ---------- scenario A: strong Bronx case ----------

def test_a_evidence_and_funds():
    b = assemble_brief(intake(), rows("a"), tract("36005040502"))
    ev = {e.request_id for e in b.evidence}
    assert "NYC-19350315" in ev
    assert b.evidence_strength.level == "strong"
    assert {"STAT-NY-02", "STAT-NY-03"} <= statute_ids(b)
    f = funds(b)
    assert f["BUL-NY-02"].status == "eligible"
    assert f["BUL-NY-04"].status == "eligible"
    assert b.fallback.needed is False


def test_evidence_only_eligible_and_in_tract():
    b = assemble_brief(intake(), rows("a"), tract("36005040502"))
    src = {r["request_id"]: r for r in rows("a")}
    for e in b.evidence:
        r = src[e.request_id]
        assert str(r["eligible"]).lower() == "true"
        assert r["census_tract_geoid"] == "36005040502"
        assert e.same_block == (r["block_address"] == BLK)


def test_every_surfaced_record_is_kept_or_excluded_with_reason():
    b = assemble_brief(intake(), rows("a"), tract("36005040502"))
    kept = {e.request_id for e in b.evidence}
    thrown = {x.request_id: x for x in b.excluded}
    for r in rows("a"):
        assert r["request_id"] in kept or r["request_id"] in thrown
    assert all(x.exclusion_reason for x in b.excluded)
    assert not kept & set(thrown)


def test_funds_all_four_once_ranked_eligible_first():
    b = assemble_brief(intake(), rows("a"), tract("36005040502"))
    assert sorted(f.bulletin_id for f in b.funds) == ["BUL-NY-01", "BUL-NY-02", "BUL-NY-03", "BUL-NY-04"]
    ranked = sorted(b.funds, key=lambda f: f.rank)
    assert [f.rank for f in ranked] == [1, 2, 3, 4]
    statuses = [f.status for f in ranked]
    first_non = next((i for i, s in enumerate(statuses) if s != "eligible"), len(statuses))
    assert all(s != "eligible" for s in statuses[first_non:])


def test_fund_max_amounts_from_bulletin_text():
    f = funds(assemble_brief(intake(), rows("a"), tract("36005040502")))
    assert (f["BUL-NY-01"].max_usd, f["BUL-NY-02"].max_usd, f["BUL-NY-03"].max_usd, f["BUL-NY-04"].max_usd) == (
        15000, 4000, 18000, 5500)
    assert f["BUL-NY-02"].intake_url == "https://legalaidnyc.org"


# ---------- scenario B: silent tract ----------

def test_b_silent_tract():
    i = intake(block_address=None, census_tract_geoid="36081086500", borough="Queens", hazards=["no_heat"],
               notice={"type": None})
    b = assemble_brief(i, rows("b"), tract("36081086500"))
    assert b.evidence == []
    assert b.evidence_strength.level == "none"
    assert b.fallback.needed is True and b.fallback.draft_311_complaint
    assert "DRAFT" in b.fallback.draft_311_complaint
    f = funds(b)
    assert f["BUL-NY-01"].status == "eligible"
    assert f["BUL-NY-03"].status in {"eligible", "pending_documents"}
    assert f["BUL-NY-02"].status == "ineligible"
    assert f["BUL-NY-04"].status == "ineligible"
    assert b.tract.silent_distress_flag is True
    assert "silent" in b.equity_note.lower()


# ---------- scenario C: Manhattan, BUL-NY-04 out of region ----------

def test_c_manhattan():
    i = intake(block_address="1300 Block St Nicholas Avenue, New York, NY", census_tract_geoid="36061026100",
               borough="Manhattan", hazards=["no_hot_water"])
    b = assemble_brief(i, rows("c"), tract("36061026100"))
    ev = {e.request_id for e in b.evidence}
    assert {"NYC-19346146", "NYC-19346147"} & ev
    f = funds(b)
    assert f["BUL-NY-02"].status == "eligible"
    assert f["BUL-NY-04"].status == "ineligible"
    assert "bronx" in f["BUL-NY-04"].why.lower()


def test_borough_derived_from_geoid_when_missing():
    i = intake(block_address="1300 Block St Nicholas Avenue, New York, NY", census_tract_geoid="36061026100",
               borough=None, hazards=["no_hot_water"])
    b = assemble_brief(i, rows("c"), tract("36061026100"))
    assert b.intake.borough == "Manhattan"
    assert funds(b)["BUL-NY-04"].status == "ineligible"


# ---------- scenario D: decoys thrown back ----------

def test_d_decoys_never_in_evidence():
    i = intake(block_address=None, census_tract_geoid=None, borough=None, hazards=["boiler", "leak"])
    b = assemble_brief(i, rows("d"), None)
    assert not any(e.request_id.startswith("DECOY-") for e in b.evidence)
    surfaced = {r["request_id"] for r in rows("d") if r["request_id"].startswith("DECOY-")}
    assert surfaced and surfaced <= {x.request_id for x in b.excluded}


# ---------- scenario E: commercial tenant ----------

def test_e_commercial_all_ineligible_not_refused():
    i = intake(household={"residential": False}, hazards=["leak"])
    b = assemble_brief(i, rows("e"), tract("36005040502"))
    res = [s for s in b.screening if s.rule == "residential"]
    assert res and res[0].result == "fail"
    assert all(f.status == "ineligible" for f in b.funds)
    assert all("residential" in f.why.lower() for f in b.funds)
    assert b.attorney_options, "brief must still give the attorney options"
    assert "attorney" in b.memo_markdown.lower()


# ---------- scenario F: short notice, 48h ----------

def test_f_short_notice_flags_procedure_defense():
    i = intake(block_address="1900 Block Andrews Avenue, New York, NY", census_tract_geoid="36005024100",
               hearing_in_hours=48, hazards=[],
               notice={"type": "rent_demand", "served_on": "2026-12-05", "days_given": 3, "rent_owed_usd": 2400})
    b = assemble_brief(i, [], tract("36005024100"))
    assert "STAT-NY-02" in statute_ids(b)
    s02 = next(s for s in b.statutes if s.statute_section_id == "STAT-NY-02")
    assert "procedure" in s02.applies_because.lower()
    rd = [s for s in b.screening if s.rule == "rent_demand_14_day"]
    assert rd and rd[0].result == "fail"
    assert b.intake.hearing_in_hours <= 72
    assert b.next_steps.days_0_3
    assert funds(b)["BUL-NY-03"].status == "pending_documents"


# ---------- income ----------

def test_income_unknown_pending():
    b = assemble_brief(intake(household={"income_band": "unknown"}), rows("a"), tract("36005040502"))
    f = funds(b)
    for bid in ("BUL-NY-01", "BUL-NY-02", "BUL-NY-03"):
        assert f[bid].status == "pending_income"
    assert f["BUL-NY-04"].status == "eligible"


def test_income_over_limit():
    b = assemble_brief(intake(household={"income_band": "gt_200_fpl"}), rows("a"), tract("36005040502"))
    f = funds(b)
    for bid in ("BUL-NY-01", "BUL-NY-02", "BUL-NY-03"):
        assert f[bid].status == "ineligible"
    assert f["BUL-NY-04"].status == "eligible"


def test_outside_nyc_all_ineligible():
    b = assemble_brief(intake(borough="Westchester", census_tract_geoid="36119000100", block_address=None),
                       [], None)
    assert all(f.status == "ineligible" for f in b.funds)


def test_urgent_hearing_ranks_case_stopping_fund_first():
    b = assemble_brief(intake(hearing_in_hours=40), rows("a"), tract("36005040502"))
    top = min(b.funds, key=lambda f: f.rank)
    assert top.bulletin_id == "BUL-NY-02"


# ---------- grounding ----------

def test_grounding_memo_ids_all_in_brief():
    b = assemble_brief(intake(), rows("a"), tract("36005040502"))
    assert grounding_violations(b) == []
    allowed = ({e.request_id for e in b.evidence} | {x.request_id for x in b.excluded}
               | statute_ids(b) | {f.bulletin_id for f in b.funds})
    assert set(ID_RE.findall(b.memo_markdown)) <= allowed


def test_grounding_detects_invented_id():
    b = assemble_brief(intake(), rows("a"), tract("36005040502"))
    b.memo_markdown += "\nSee NYC-99999999 and STAT-NY-09."
    assert set(grounding_violations(b)) == {"NYC-99999999", "STAT-NY-09"}


def test_assemble_strips_invented_ids_from_model_memo():
    memo = "DRAFT for paralegal review\nEvidence NYC-19350315 and NYC-99999999. Fund BUL-NY-07."
    b = assemble_brief(intake(), rows("a"), tract("36005040502"), memo_markdown=memo)
    assert "NYC-99999999" not in b.memo_markdown and "BUL-NY-07" not in b.memo_markdown
    assert "NYC-19350315" in b.memo_markdown
    assert grounding_violations(b) == []
    assert any("NYC-99999999" in t.why for t in b.trace)


def test_excluded_record_cannot_be_cited_as_evidence_in_memo():
    # A memo may name a thrown-back record (rule 12), but it must be in `excluded`, never `evidence`.
    b = assemble_brief(intake(block_address=None, census_tract_geoid=None, borough=None), rows("d"), None)
    for rid in ID_RE.findall(b.memo_markdown):
        if rid.startswith("DECOY-"):
            assert rid in {x.request_id for x in b.excluded}


# ---------- invariants ----------

@pytest.mark.parametrize("name,geoid", [("a", "36005040502"), ("c", "36061026100"), ("e", "36005040502")])
def test_invariants_in_output(name, geoid):
    b = assemble_brief(intake(census_tract_geoid=geoid), rows(name), tract(geoid))
    text = b.model_dump_json().lower()
    assert "audit_" not in text
    assert "you have a case" not in text and "you have no case" not in text
    assert "block-level" in b.evidence_boundary.lower()
    assert "modeled" in b.evidence_boundary.lower()
    assert "tenant's account" in b.evidence_boundary.lower()
    assert "DRAFT for paralegal review" in b.memo_markdown
    assert "modeled" in b.tract.provenance_note.lower()
