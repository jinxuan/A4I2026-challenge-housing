"""README use case R0-R7 in ONE session, as the frontend runs it (frontend/cases.js TC-R0..TC-R7).

Bugs found by the frontend lane on 2026-12-08:
  4. R1's follow-up re-search lowered evidence_strength below R0's.
  5. R2 could not find "that boiler shutdown complaint" among the excluded records.
  6. R5 said "Tract not identified" for the 2700 block of Decatur Ave (tract 36005040502).
Live tests (local runner, or AGENT_URL), same harness as test_scenarios.py.
"""
import re

import pytest

from test_scenarios import run

R = [
    "A mother of two arrives with a three-day nonpayment notice on the 2700 block of Decatur Ave in the Bronx. "
    "The radiators have been ice cold for two weeks and water from upstairs is dripping near the kitchen fuse box. "
    "Court is Monday at 9am. Income at or below 200% FPL.",
    "Find open residential complaints near this block that match heat loss or water intrusion.",
    "Why did you exclude that boiler shutdown complaint?",
    "Which statute covers the habitability defense?",
    "Which fund fits, and does it need an open case?",
    "How do eviction pressure and rent burden in this tract compare with the metro?",
    "Equity Audit: where might 311 under-reporting blind us?",
    "Draft the intake memo.",
]
ID_RE = re.compile(r"\b(?:NYC-\d+|DECOY-[A-Z]+-\d+|STAT-NY-\d+|BUL-NY-\d+)\b")
LEVEL = {"none": 0, "moderate": 1, "strong": 2}


@pytest.fixture(scope="module")
def r0():
    return run(R[:1])


@pytest.fixture(scope="module")
def session():
    return run(R)


def _ids(b):
    return ({e["request_id"] for e in b["evidence"]} | {x["request_id"] for x in b["excluded"]}
            | {s["statute_section_id"] for s in b["statutes"]} | {f["bulletin_id"] for f in b["funds"]})


def test_r0_brief_has_tract(r0):
    b = r0["brief"]
    assert b, "R0 produced no brief"
    assert b["intake"]["census_tract_geoid"] == "36005040502"
    assert b["tract"]["annual_filings_modeled"] is not None


def test_followups_never_lower_strength(r0, session):
    before = r0["brief"]["evidence_strength"]["level"]
    after = session["brief"]["evidence_strength"]["level"]
    assert LEVEL[after] >= LEVEL[before], (before, after)
    if before == "strong":
        assert "moderate" not in session["texts"][1].lower()


def test_r2_names_an_excluded_record_with_its_reason(session):
    b, text = session["brief"], session["texts"][2]
    excluded = {x["request_id"]: x["exclusion_reason"] for x in b["excluded"]}
    named = [i for i in ID_RE.findall(text) if i in excluded]
    assert named, f"R2 named no excluded record: {text!r}"
    assert "don't see" not in text.lower() and "do not see" not in text.lower()


def test_r5_uses_the_tract(session):
    text = session["texts"][5]
    assert "36005040502" in text
    assert "modeled" in text.lower()
    assert "not identified" not in text.lower()


def test_r7_memo_is_a_draft(session):
    assert "DRAFT for paralegal review" in session["texts"][7]


def test_every_cited_id_is_in_the_brief(session):
    allowed = _ids(session["brief"])
    for i, t in enumerate(session["texts"]):
        assert set(ID_RE.findall(t)) <= allowed, (f"R{i}", set(ID_RE.findall(t)) - allowed)


def test_no_decoy_as_evidence_and_no_case_verdict(session):
    b = session["brief"]
    assert not any(e["request_id"].startswith("DECOY-") for e in b["evidence"])
    blob = " ".join(session["texts"]).lower()
    assert "you have a case" not in blob and "you have no case" not in blob
