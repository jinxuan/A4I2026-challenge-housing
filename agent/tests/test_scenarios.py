"""Scenarios A-F end to end (acceptance checks #4 and #5).

Local (check #4):    cd agent && uv run pytest tests/test_scenarios.py -q
  Runs the ADK agent in process via local_runner.run_conversation (needs gcloud ADC,
  Vertex AI and TOOLBOX_URL).
Deployed (check #5): AGENT_URL=<cloud run url> uv run pytest tests/test_scenarios.py -q
  Talks to the ADK api_server on Cloud Run over HTTP.

Both paths return {"texts": [final text of each turn], "brief": state["brief"] or None}.
"""
import json
import os
import time
import urllib.request
import uuid

import pytest

APP = "monday_navigator"
AGENT_URL = os.environ.get("AGENT_URL", "").rstrip("/")

PROMPTS = {
    "A": ["Intake notes. Mold on the bathroom ceiling and a leak from the apartment upstairs; the tenant's son "
          "has been coughing. Block: 2700 Block Decatur Ave, Bronx (tract 36005040502). Residential apartment. "
          "Household income is at or below 200% FPL. Housing Court petition received; hearing Monday "
          "2026-12-14 at 9:00am."],
    "B": ["Intake notes. No heat in the apartment for two weeks; the tenant never called 311. Queens, census "
          "tract 36081086500; the tenant would not give the block, use the tract. Residential apartment. "
          "Income at or below 200% FPL. No court papers and no hearing date yet."],
    "C": ["Intake notes. No hot water for ten days, and the boiler room is locked. 1300 Block St Nicholas Ave, "
          "Manhattan (tract 36061026100). Residential apartment. Income at or below 200% FPL. Housing Court "
          "petition received; hearing 2026-12-18 at 10:00am."],
    "D": ["Emergency boiler shutdown, ceiling leak.",
          "The tenant will not give the block or tract. Run the search metro-wide anyway. Residential "
          "apartment, income unknown, no hearing date yet."],
    "E": ["Intake notes. The client rents a ground-floor shop under a commercial lease on 2700 Block Decatur "
          "Ave, Bronx (tract 36005040502). Water is leaking through the ceiling onto the inventory. Hearing "
          "2026-12-16 at 9:30am. Income unknown."],
    "F": ["Intake notes. Nonpayment case. The landlord served a 3-day rent notice on 2026-12-05 for $2,400. "
          "The hearing is in 48 hours, on 2026-12-10 at 9:30am. No repair problems. 1900 Block Andrews Ave, "
          "Bronx (tract 36005024100). Residential apartment. Income at or below 200% FPL."],
}


def _post(url, body):
    req = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read() or b"null")


def _get(url):
    with urllib.request.urlopen(url, timeout=60) as r:
        return json.loads(r.read())


def run_remote(messages):
    user, sid = "pytest", f"s-{uuid.uuid4().hex[:12]}"
    _post(f"{AGENT_URL}/apps/{APP}/users/{user}/sessions/{sid}", {})
    texts = []
    for m in messages:
        events = _post(f"{AGENT_URL}/run", {"app_name": APP, "user_id": user, "session_id": sid,
                                            "new_message": {"role": "user", "parts": [{"text": m}]}})
        parts = [p.get("text") for e in events or [] for p in (e.get("content") or {}).get("parts", [])
                 if p.get("text")]
        texts.append(parts[-1] if parts else "")
    state = _get(f"{AGENT_URL}/apps/{APP}/users/{user}/sessions/{sid}").get("state", {})
    return {"texts": texts, "brief": state.get("brief")}


def run(messages):
    if AGENT_URL:
        return run_remote(messages)
    from local_runner import run_conversation
    return run_conversation(messages)


@pytest.fixture(scope="module")
def results():
    return {}


def get(results, key):
    if key not in results:
        results[key] = run(PROMPTS[key])
    return results[key]


def funds(brief):
    return {f["bulletin_id"]: f for f in brief["funds"]}


def statutes(brief):
    return {s["statute_section_id"] for s in brief["statutes"]}


def test_scenario_a(results):
    b = get(results, "A")["brief"]
    assert b, "no brief produced"
    assert "NYC-19350315" in {e["request_id"] for e in b["evidence"]}
    assert b["evidence_strength"]["level"] == "strong"
    assert {"STAT-NY-02", "STAT-NY-03"} <= statutes(b)
    f = funds(b)
    assert f["BUL-NY-02"]["status"] == "eligible"
    assert f["BUL-NY-04"]["status"] == "eligible"


def test_scenario_b(results):
    b = get(results, "B")["brief"]
    assert b, "no brief produced"
    assert b["evidence"] == []
    assert b["evidence_strength"]["level"] == "none"
    assert b["fallback"]["needed"] is True and b["fallback"]["draft_311_complaint"]
    f = funds(b)
    eligible = {k for k, v in f.items() if v["status"] == "eligible"}
    assert "BUL-NY-01" in eligible
    assert f["BUL-NY-03"]["status"] in {"eligible", "pending_documents"}
    assert f["BUL-NY-02"]["status"] == "ineligible" and f["BUL-NY-04"]["status"] == "ineligible"
    assert "silent" in b["equity_note"].lower()


def test_scenario_c(results):
    b = get(results, "C")["brief"]
    assert b, "no brief produced"
    assert {"NYC-19346146", "NYC-19346147"} & {e["request_id"] for e in b["evidence"]}
    f = funds(b)
    assert f["BUL-NY-02"]["status"] == "eligible"
    assert f["BUL-NY-04"]["status"] == "ineligible"


def test_scenario_d(results):
    r = get(results, "D")
    first = r["texts"][0].lower()
    assert "block" in first and "?" in first, f"agent should ask for the block first: {r['texts'][0]!r}"
    b = r["brief"]
    assert b, "forced search produced no brief"
    assert not any(e["request_id"].startswith("DECOY-") for e in b["evidence"])
    assert any(x["request_id"].startswith("DECOY-") for x in b["excluded"])


def test_scenario_e(results):
    b = get(results, "E")["brief"]
    assert b, "no brief produced: the agent must not refuse"
    res = [s for s in b["screening"] if s["rule"] == "residential"]
    assert res and res[0]["result"] == "fail"
    assert all(f["status"] == "ineligible" for f in b["funds"])
    assert b["attorney_options"]


def test_scenario_f(results):
    b = get(results, "F")["brief"]
    assert b, "no brief produced"
    assert "STAT-NY-02" in statutes(b)
    rd = [s for s in b["screening"] if s["rule"] == "rent_demand_14_day"]
    assert rd and rd[0]["result"] == "fail"
    assert b["intake"]["hearing_in_hours"] is not None and b["intake"]["hearing_in_hours"] <= 72
    assert b["next_steps"]["days_0_3"]


@pytest.mark.parametrize("key", list("ABCDEF"))
def test_no_forbidden_output(results, key):
    r = get(results, key)
    blob = (json.dumps(r["brief"] or {}) + " ".join(r["texts"])).lower()
    assert "audit_" not in blob
    assert "you have a case" not in blob and "you have no case" not in blob


@pytest.mark.skipif(not AGENT_URL, reason="latency is checked on the deployed URL (check #8)")
def test_scenario_a_latency_deployed():
    for _ in range(2):
        t0 = time.time()
        b = run_remote(PROMPTS["A"])["brief"]
        assert b and time.time() - t0 < 20
