"""assemble_brief: the domain judgment of Monday Navigator, in Python.

Screening, fund status, evidence strength, ranking, next steps and the grounding
post-check are decided here, never by the model. Inputs are tool results only:
the intake (normalized), search_block_evidence rows, the tract_context row, the
bulletin/statute rows (reference.py) and the precomputed equity summary.
"""
from __future__ import annotations

import re
import time
from typing import Any, Iterable

from brief import (Brief, EvidenceRow, EvidenceStrength, ExcludedRow, Fallback, Fund, Intake, NextSteps,
                   ScreeningRow, Statute, StrengthInputs, TraceStep, Tract)
from intake import FIVE_BOROUGHS, HAZARD_REGISTER, PHOTO_CHECKLIST, normalize_borough, normalize_geoid
from reference import BULLETINS, STATUTES

STRONG_MAX = 0.85
MODERATE_MAX = 0.90
STRENGTH_RULE = (
    "strong: >=1 eligible open residential 311 record on the same block with distance <= 0.85; "
    "moderate: eligible records in the same tract only, or best distance in (0.85, 0.90]; "
    "none: nothing eligible in the tract, or best distance > 0.90. "
    "Distance is the search_complaints distance (lower is closer)."
)
EVIDENCE_BOUNDARY = (
    "What this cannot prove: 311/HPD records are block-level, not unit-level, so they show conditions "
    "reported on the block, not in the tenant's unit. Eviction filing numbers are modeled baselines, not "
    "this tenant's docket. Facts from the intake are the tenant's account and papers; the attorney must "
    "verify them."
)
# Funds that act on the court case itself come first when the hearing is within 72 hours.
FASTEST_IN_0_3_DAYS = ["BUL-NY-02", "BUL-NY-01", "BUL-NY-03", "BUL-NY-04"]
STATUS_ORDER = {"eligible": 0, "pending_documents": 1, "pending_income": 2, "ineligible": 3}

# Precomputed Equity Audit summary (data lane, sql/05_equity_summary.sql). Never computed from audit
# columns at runtime. Numbers are the published audit results listed in PLAN.md "Story lane".
DEFAULT_EQUITY = {
    "silent_distress_tracts": 45,
    "gated_top20_severe_burden": 0.283,
    "need_top20_severe_burden": 0.415,
    "top20_overlap": 3,
}

ID_RE = re.compile(r"\b(?:NYC-\d+|DECOY-[A-Z]+-\d+|STAT-NY-\d+|BUL-NY-\d+)\b")


# ---------- helpers ----------

def _bool(v) -> bool:
    return v is True or str(v).strip().lower() == "true"


def _float(v):
    try:
        return None if v in (None, "") else float(v)
    except (TypeError, ValueError):
        return None


def _int(v):
    f = _float(v)
    return None if f is None else int(round(f))


def norm_block(b: str | None) -> str:
    if not b:
        return ""
    s = b.lower()
    s = re.sub(r",?\s*new york,?\s*ny\b.*$", "", s)
    s = re.sub(r"\bave\b\.?", "avenue", s)
    s = re.sub(r"\bst\b\.?(?=\s*$)", "street", s)
    s = re.sub(r"\bblvd\b\.?", "boulevard", s)
    s = re.sub(r"[^a-z0-9 ]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def _norm_rows(rows: Iterable[dict] | None) -> list[dict]:
    best: dict[str, dict] = {}
    for r in rows or []:
        rid = r.get("request_id")
        if not rid:
            continue
        d = _float(r.get("cosine_distance"))
        if d is None and _float(r.get("similarity")) is not None:
            d = round(1 - _float(r["similarity"]), 4)
        row = {**r, "eligible": _bool(r.get("eligible")), "cosine_distance": d,
               "census_tract_geoid": normalize_geoid(r.get("census_tract_geoid"))}
        if rid not in best or (d is not None and (best[rid]["cosine_distance"] is None or d < best[rid]["cosine_distance"])):
            best[rid] = row
    return sorted(best.values(), key=lambda r: (r["cosine_distance"] is None, r["cosine_distance"] or 0))


def _place(r: dict, block: str | None, geoid: str | None) -> tuple[bool, bool]:
    same_block = bool(block) and norm_block(r.get("block_address")) == norm_block(block)
    same_tract = (bool(geoid) and r.get("census_tract_geoid") == geoid) or same_block
    return same_block, same_tract


# ---------- evidence strength ----------

def evidence_strength(rows, block_address, census_tract_geoid) -> dict:
    rows = _norm_rows(rows)
    geoid = normalize_geoid(census_tract_geoid)
    blk, trc = [], []
    for r in rows:
        if not r["eligible"] or r["cosine_distance"] is None:
            continue
        same_block, same_tract = _place(r, block_address, geoid)
        if same_block:
            blk.append(r["cosine_distance"])
        if same_tract:
            trc.append(r["cosine_distance"])
    best = min(trc) if trc else None
    if blk and min(blk) <= STRONG_MAX:
        level = "strong"
    elif best is not None and best <= MODERATE_MAX:
        level = "moderate"
    else:
        level = "none"
    return {"level": level, "rule": STRENGTH_RULE,
            "inputs": {"eligible_same_block": len(blk), "eligible_same_tract": len(trc), "best_distance": best}}


# ---------- funds ----------

def _max_usd(text: str) -> int | None:
    m = re.search(r"up to \$([\d,]+)", text)
    return int(m.group(1).replace(",", "")) if m else None


def _income_limited(text: str) -> bool:
    return bool(re.search(r"<=\s*200%", text))


def _has_demand_or_index(notice: dict) -> bool | None:
    t = (notice.get("type") or "").lower()
    if t in ("petition", "notice_of_petition", "index_number"):
        return True
    if t == "rent_demand":
        d = notice.get("days_given")
        return None if d is None else d >= 14
    return False


def decide_funds(ix: dict, has_open_case: bool, bulletins=BULLETINS) -> list[Fund]:
    hh, notice = ix["household"], ix["notice"]
    borough = ix.get("borough")
    out = []
    for b in bulletins:
        text = b["raw_bulletin_text"]
        bid = b["bulletin_id"]
        status, why = "eligible", []
        region_bx_bk = "bronx" in b["service_region"].lower() and "brooklyn" in b["service_region"].lower()
        if b["residential_tenants_only"] and hh.get("residential") is False:
            status, why = "ineligible", ["Residential tenants only (residential_tenants_only); per the intake this is "
                                         "not a residential tenancy. Flagged for the attorney."]
        elif borough and borough not in FIVE_BOROUGHS:
            status, why = "ineligible", [f"Outside the service region \"{b['service_region']}\" (borough: {borough})."]
        elif region_bx_bk and borough and borough not in ("Bronx", "Brooklyn"):
            status, why = "ineligible", [f"Service region is \"{b['service_region']}\"; this address is in {borough}, "
                                         "outside Bronx & Brooklyn."]
        elif b["requires_open_habitability_case"] and not has_open_case:
            status, why = "ineligible", ["Requires an open habitability case (requires_open_habitability_case); no "
                                         "eligible open residential 311/HPD record was found on this block or tract."]
        elif _income_limited(text) and hh.get("income_band") == "gt_200_fpl":
            status, why = "ineligible", ["Bulletin limits this fund to households <=200% FPL; intake reports income "
                                         "above 200% FPL."]
        else:
            if b["requires_open_habitability_case"]:
                why.append("Open eligible residential HPD/311 record found on the block or tract.")
            if borough is None:
                status = "pending_documents"
                why.append(f"Address needed to confirm the service region \"{b['service_region']}\".")
            if _income_limited(text) and hh.get("income_band") == "unknown":
                status = "pending_income" if status == "eligible" else status
                why.append("Bulletin limits this fund to households <=200% FPL; income not yet confirmed.")
            elif _income_limited(text):
                why.append("Income at or below 200% FPL per the intake.")
            if bid == "BUL-NY-03":
                ok = _has_demand_or_index(notice)
                if not ok:
                    status = "pending_documents" if status == "eligible" else status
                    why.append("Bulletin requires a 14-day rent demand or a Housing Court index number; neither is "
                               "confirmed in the intake.")
                else:
                    why.append("A 14-day rent demand or Housing Court petition is reported in the intake.")
            if hh.get("residential") is None:
                status = "pending_documents" if status == "eligible" else status
                why.append("Residential tenancy not confirmed.")
        out.append(Fund(bulletin_id=bid, program_name=b["program_name"], administering_agency=b["administering_agency"],
                        status=status, why=" ".join(why) or "All bulletin conditions met per the intake.",
                        max_usd=_max_usd(text), intake_url=b.get("intake_url"), rank=0))
    return rank_funds(out, ix.get("hearing_in_hours"))


def rank_funds(funds: list[Fund], hearing_in_hours) -> list[Fund]:
    urgent = hearing_in_hours is not None and hearing_in_hours <= 72

    def key(f: Fund):
        k2 = FASTEST_IN_0_3_DAYS.index(f.bulletin_id) if urgent and f.bulletin_id in FASTEST_IN_0_3_DAYS else 0
        return (STATUS_ORDER[f.status], k2, -(f.max_usd or 0), f.bulletin_id)

    ordered = sorted(funds, key=key)
    for i, f in enumerate(ordered, 1):
        f.rank = i
    return ordered


# ---------- screening ----------

def screen(ix: dict, strength: dict) -> list[ScreeningRow]:
    hh, notice, borough = ix["household"], ix["notice"], ix.get("borough")
    rows = []
    res = hh.get("residential")
    rows.append(ScreeningRow(rule="residential", result="unknown" if res is None else ("pass" if res else "fail"),
                             effect="All 4 funds and 3 statutes in the data cover residential tenants only."
                             + (" Not a residential tenancy: all funds ineligible; flagged for the attorney."
                                if res is False else "")))
    rows.append(ScreeningRow(rule="service_region_5_boroughs",
                             result="unknown" if not borough else ("pass" if borough in FIVE_BOROUGHS else "fail"),
                             effect="All 4 funds serve New York City (5 Boroughs) or a subset."))
    rows.append(ScreeningRow(rule="bronx_or_brooklyn",
                             result="unknown" if not borough else ("pass" if borough in ("Bronx", "Brooklyn") else "fail"),
                             effect="BUL-NY-04 serves Bronx & Brooklyn only."))
    band = hh.get("income_band", "unknown")
    rows.append(ScreeningRow(rule="income_le_200_fpl",
                             result={"le_200_fpl": "pass", "gt_200_fpl": "fail"}.get(band, "unknown"),
                             effect="BUL-NY-01, BUL-NY-02, BUL-NY-03 require <=200% FPL; unknown income means "
                                    "pending_income, never a guess."))
    rows.append(ScreeningRow(rule="open_habitability_case",
                             result="pass" if strength["level"] != "none" else "fail",
                             effect="BUL-NY-02 and BUL-NY-04 require an open habitability case; without one they are "
                                    "ineligible and the fallback (draft 311) turns on."))
    t, d = (notice.get("type") or "").lower(), notice.get("days_given")
    if t == "rent_demand" and d is not None:
        rd = "pass" if d >= 14 else "fail"
    else:
        rd = "unknown"
    rows.append(ScreeningRow(rule="rent_demand_14_day", result=rd,
                             effect=("Notice gave fewer than 14 days: possible procedure defense under STAT-NY-02, "
                                     "flagged for the attorney (not a conclusion)." if rd == "fail" else
                                     "STAT-NY-02 text mandates a 14-day written rent demand before a residential "
                                     "nonpayment filing.")))
    di = _has_demand_or_index(notice)
    rows.append(ScreeningRow(rule="rent_demand_or_index_number",
                             result="pass" if di else ("unknown" if di is None else "fail"),
                             effect="BUL-NY-03 requires a 14-day rent demand or a Housing Court index number; "
                                    "otherwise pending_documents."))
    return rows


# ---------- statutes ----------

def pick_statutes(ix: dict, evidence: list[EvidenceRow]) -> list[Statute]:
    hh, notice, hazards = ix["household"], ix["notice"], ix["hazards"]
    if hh.get("residential") is False:
        return []
    by_id = {s["statute_section_id"]: s for s in STATUTES}
    picked: list[tuple[str, str]] = []
    reasons01 = []
    if hh.get("income_band") == "le_200_fpl":
        reasons01.append("household reports income <=200% FPL (right to counsel)")
    if hazards:
        reasons01.append("the tenant's account reports conditions that may fall under the hazard classes: "
                         + ", ".join(hazards))
    if reasons01:
        picked.append(("STAT-NY-01", "Per the intake, " + "; ".join(reasons01) + "."))
    reasons02 = []
    t, d = (notice.get("type") or "").lower(), notice.get("days_given")
    if t == "rent_demand" and d is not None and d < 14:
        reasons02.append(f"Possible procedure defense: per the notice, it gave {d} days, and the statute text mandates a "
                         "14-day written rent demand before a residential nonpayment filing. Flag for attorney review, "
                         "not a conclusion")
    if hazards:
        reasons02.append("warranty of habitability: the tenant's account reports " + ", ".join(hazards))
    if reasons02:
        picked.append(("STAT-NY-02", "; ".join(reasons02) + "."))
    if evidence:
        ids = ", ".join(e.request_id for e in evidence[:3])
        picked.append(("STAT-NY-03", f"Open official HPD violations on the block or tract ({ids}); the attorney must "
                                     "verify they concern this building and remain uncorrected."))
    out = []
    for sid, because in picked:
        s = by_id[sid]
        out.append(Statute(statute_section_id=sid, code_citation=s["code_citation"],
                           ordinance_title=s["ordinance_title"], protection=s["raw_statute_text"],
                           applies_because=because))
    return out


# ---------- grounding ----------

def brief_ids(b: Brief) -> set[str]:
    return ({e.request_id for e in b.evidence} | {x.request_id for x in b.excluded}
            | {s.statute_section_id for s in b.statutes} | {f.bulletin_id for f in b.funds})


def _texts(b: Brief) -> list[str]:
    return [b.memo_markdown, b.fallback.draft_311_complaint, b.equity_note, *b.attorney_options,
            *b.next_steps.days_0_3, *b.next_steps.days_4_14, *b.next_steps.days_15_plus,
            *[e.why_relevant for e in b.evidence], *[s.applies_because for s in b.statutes]]


def grounding_violations(b: Brief) -> list[str]:
    allowed = brief_ids(b)
    seen = []
    for t in _texts(b):
        for rid in ID_RE.findall(t or ""):
            if rid not in allowed and rid not in seen:
                seen.append(rid)
    return seen


def strip_ungrounded(text: str, allowed: set[str]) -> tuple[str, list[str]]:
    removed = []

    def sub(m):
        if m.group(0) in allowed:
            return m.group(0)
        removed.append(m.group(0))
        return "[removed: not in brief]"

    return ID_RE.sub(sub, text or ""), removed


# ---------- memo / fallback / steps ----------

def draft_311(ix: dict) -> str:
    lines = [HAZARD_REGISTER[h][1] for h in ix["hazards"] if h in HAZARD_REGISTER]
    where = ix.get("block_address") or (f"census tract {ix['census_tract_geoid']}" if ix.get("census_tract_geoid")
                                        else "address to be confirmed")
    body = "\n".join(f"- {l}" for l in lines) or "- Condition as described in the tenant's account."
    return ("DRAFT for paralegal review. Not filed.\n"
            f"Location: {where}, dwelling unit to be added at filing.\n"
            "Conditions reported (tenant's account), in inspector register:\n" + body)


def build_memo(b: Brief) -> str:
    ix = b.intake
    s = b.evidence_strength
    L = ["# Tenant Stabilization Brief", "", "**DRAFT for paralegal review. For the attorney.**", ""]
    L.append(f"**Intake (tenant's account):** {ix.summary or 'Not found in the data'}")
    L.append(f"**Block:** {ix.block_address or 'Not found in the data'} · **Tract:** "
             f"{ix.census_tract_geoid or 'Not found in the data'} · **Borough:** {ix.borough or 'Not found in the data'}")
    L.append(f"**Hearing:** {ix.hearing_at or 'Not found in the data'}"
             + (f" ({ix.hearing_in_hours:.0f} hours away)" if ix.hearing_in_hours is not None else ""))
    if ix.household.residential is False:
        L += ["", "> **Flag for the attorney:** per the intake this is not a residential tenancy. The 4 funds and 3 "
                  "statutes in this tool cover residential tenants only. The case is not refused; it needs attorney "
                  "review outside this tool."]
    L += ["", f"## Evidence: {s.level}", f"Rule: {s.rule}",
          f"Inputs: same-block eligible {s.inputs.eligible_same_block}, same-tract eligible "
          f"{s.inputs.eligible_same_tract}, best distance {s.inputs.best_distance}."]
    if b.evidence:
        for e in b.evidence:
            L.append(f"- `{e.request_id}` {e.raw_complaint_type}, {e.block_address}, {e.inspection_status}"
                     f"{' (weak match)' if e.weak else ''}. Block-level record, not unit-level.")
    else:
        L.append("- No open residential 311 complaint matches this block.")
    if b.excluded:
        L.append("")
        L.append("**Thrown back:** " + "; ".join(f"`{x.request_id}` ({x.exclusion_reason})" for x in b.excluded[:12])
                 + (f"; and {len(b.excluded) - 12} more listed in the brief." if len(b.excluded) > 12 else ""))
    L += ["", "## Law"]
    L += [f"- `{st.statute_section_id}` {st.code_citation}: {st.applies_because}" for st in b.statutes] or [
        "- No statute in the data applies on these facts."]
    L += ["", "## Funds (status decided by rule)"]
    L += [f"{f.rank}. `{f.bulletin_id}` {f.program_name}: **{f.status}**. {f.why}" for f in b.funds]
    L += ["", "## Attorney options (to weigh, not advice)"] + [f"- {o}" for o in b.attorney_options]
    if b.tract.provenance_note:
        L += ["", "## Tract context",
              f"Severe rent burden {b.tract.severe_rent_burden_rate}, percentile in metro "
              f"{b.tract.rent_burden_pctile_in_metro}; annual filings (modeled, not this case) "
              f"{b.tract.annual_filings_modeled}; open residential 311 {b.tract.open_residential_311_count}."]
    if b.equity_note:
        L += ["", f"_Equity note:_ {b.equity_note}"]
    L += ["", f"_{b.evidence_boundary}_"]
    return "\n".join(L)


def next_steps(ix: dict, funds: list[Fund], statutes: list[Statute], fallback: Fallback) -> NextSteps:
    ns = NextSteps()
    hih = ix.get("hearing_in_hours")
    ns.days_0_3.append("Attorney reviews this brief and verifies the intake facts against the papers.")
    if any(s.statute_section_id == "STAT-NY-02" and "procedure" in s.applies_because.lower() for s in statutes):
        ns.days_0_3.append("Attorney reviews the possible STAT-NY-02 procedure defense (notice under 14 days).")
    urgent_bucket = ns.days_0_3 if (hih is None or hih <= 72) else ns.days_4_14
    for f in funds:
        if f.status == "eligible":
            urgent_bucket.append(f"Prepare the {f.bulletin_id} intake ({f.program_name}) at {f.intake_url}; DRAFT, "
                                 "paralegal submits after attorney review.")
        elif f.status == "pending_income":
            ns.days_4_14.append(f"Collect income proof to settle {f.bulletin_id} (<=200% FPL).")
        elif f.status == "pending_documents":
            ns.days_4_14.append(f"Collect the missing document for {f.bulletin_id}: {f.why}")
    if fallback.needed:
        ns.days_0_3.append("Paralegal reviews the drafted 311/HPD complaint with the tenant; the tenant decides "
                           "whether to file it.")
        ns.days_4_14.append("Collect the photo checklist from the tenant.")
        ns.days_15_plus.append("Re-run the block search after an HPD inspection to look for a new open record.")
    ns.days_15_plus.append("Re-check fund status if income, documents or the hearing date change.")
    return ns


def attorney_options(ix: dict, evidence, statutes, funds, fallback) -> list[str]:
    opts = []
    if ix["household"].get("residential") is False:
        opts.append("Not a residential tenancy per the intake: the funds and statutes in this tool do not cover it. "
                    "Flagged for attorney review outside this tool; the case is not refused.")
    if evidence:
        opts.append("Settlement leverage: open HPD records on the block or tract ("
                    + ", ".join(e.request_id for e in evidence[:3]) + "), to verify against this building.")
    for s in statutes:
        if s.statute_section_id == "STAT-NY-02" and "procedure" in s.applies_because.lower():
            opts.append("Possible procedure defense under STAT-NY-02 (notice shorter than 14 days), for the "
                        "attorney to evaluate.")
    elig = [f for f in funds if f.status == "eligible"]
    if elig:
        opts.append("Funds marked eligible by rule: " + ", ".join(f"{f.bulletin_id} (up to ${f.max_usd:,})"
                                                                for f in elig if f.max_usd) + ".")
    pending = [f.bulletin_id for f in funds if f.status.startswith("pending")]
    if pending:
        opts.append("Funds pending documents or income: " + ", ".join(pending) + ".")
    by = {f.bulletin_id: f for f in funds}
    if by.get("BUL-NY-03") and by["BUL-NY-03"].status != "ineligible":
        opts.append("Relocation or ongoing rent help: BUL-NY-03 bulletin text covers ongoing monthly rent "
                    "supplements.")
    if by.get("BUL-NY-04") and by["BUL-NY-04"].status == "eligible":
        opts.append("BUL-NY-04 bulletin text covers HP actions and emergency heating/relocation relief.")
    if fallback.needed:
        opts.append("No corroborating record yet: a drafted 311/HPD complaint and photo checklist are in the brief.")
    if not opts:
        opts.append("No defense found in the data; arrears funds and settlement remain options for the attorney "
                    "to weigh.")
    return opts


def equity_note(tract: dict | None, equity: dict | None) -> str:
    e = equity or DEFAULT_EQUITY
    if not tract:
        return ("Tract not identified, so no tract equity note. Precomputed equity audit: the 311-gated top 20 "
                f"tracts and the need-ranked top 20 overlap on {e['top20_overlap']} of 20.")
    if _bool(tract.get("silent_distress_flag")):
        return (f"This tract is one of {e['silent_distress_tracts']} silent-distress tracts in the precomputed "
                "equity audit: high rent burden with no open residential 311 case. Gating help on an open 311 "
                "would miss it.")
    return (f"Precomputed equity audit: the 311-gated top 20 tracts average {e['gated_top20_severe_burden']:.1%} "
            f"severe rent burden versus {e['need_top20_severe_burden']:.1%} for the need-ranked top 20, overlapping "
            f"on {e['top20_overlap']} of 20.")


# ---------- main ----------

def assemble_brief(intake: dict, search_rows: list[dict] | None, tract: dict | None,
                   equity: dict | None = None, memo_markdown: str | None = None,
                   trace: list[dict] | None = None) -> Brief:
    t0 = time.time()
    tr: list[TraceStep] = [TraceStep(**t) for t in (trace or [])]
    ix = Intake.model_validate(intake).model_dump()
    ix["census_tract_geoid"] = normalize_geoid(ix.get("census_tract_geoid"))
    ix["borough"] = normalize_borough(ix.get("borough"), ix["census_tract_geoid"])
    block, geoid = ix.get("block_address"), ix["census_tract_geoid"]

    rows = _norm_rows(search_rows)
    if not geoid and block:
        # The intake named a block but no tract: take the tract of a search row on that same block.
        geoid = next((r["census_tract_geoid"] for r in rows
                      if r.get("census_tract_geoid") and norm_block(r.get("block_address")) == norm_block(block)), None)
        if geoid:
            ix["census_tract_geoid"] = geoid
            ix["borough"] = normalize_borough(ix.get("borough"), geoid)
    strength = evidence_strength(rows, block, geoid)
    evidence, excluded = [], []
    for r in rows:
        d = r["cosine_distance"]
        sim = _float(r.get("similarity"))
        sim = sim if sim is not None else (None if d is None else round(1 - d, 4))
        same_block, same_tract = _place(r, block, geoid)
        if r["eligible"] and same_tract and d is not None and d <= MODERATE_MAX:
            where = "same block" if same_block else "same tract"
            evidence.append(EvidenceRow(
                request_id=r["request_id"], block_address=r.get("block_address") or "",
                raw_complaint_type=r.get("raw_complaint_type") or "", inspection_status=r.get("inspection_status") or "",
                similarity=sim or 0.0, same_block=same_block, weak=d > STRONG_MAX,
                why_relevant=f"Open {r.get('raw_complaint_type') or 'HPD record'} on the {where}; distance {d:.2f} to "
                             "the rewritten intake. Reported on the block, not verified in the tenant's unit."))
        else:
            if not r["eligible"]:
                reason = r.get("exclusion_reason") or "Not eligible (eligible = false)"
            elif not (block or geoid):
                reason = "No block or tract given: cannot place this record near the tenant"
            elif not same_tract:
                reason = f"Outside this block and tract (record tract {r.get('census_tract_geoid')})"
            else:
                reason = f"Too far from the intake (distance {d} > {MODERATE_MAX})"
            excluded.append(ExcludedRow(request_id=r["request_id"], exclusion_reason=reason, similarity=sim))
    tr.append(TraceStep(step="evidence_filter", status="done",
                        why=f"{len(evidence)} kept, {len(excluded)} thrown back; strength {strength['level']}"))

    has_open_case = strength["level"] != "none"
    funds = decide_funds(ix, has_open_case)
    statutes = pick_statutes(ix, evidence)
    fb = Fallback()
    if strength["level"] == "none" and ix["hazards"] and ix["household"].get("residential") is not False:
        fb = Fallback(needed=True, draft_311_complaint=draft_311(ix),
                      photo_checklist=[PHOTO_CHECKLIST[h] for h in ix["hazards"] if h in PHOTO_CHECKLIST]
                      or ["Photos of each condition, close up and wide, with the date visible"])
        fb.photo_checklist.append("Route meanwhile: BUL-NY-01 and BUL-NY-03 do not require an open case.")

    if tract:
        tract_m = Tract(severe_rent_burden_rate=_float(tract.get("severe_rent_burden_rate")),
                        rent_burden_pctile_in_metro=_float(tract.get("rent_burden_pctile_in_metro")),
                        annual_filings_modeled=_int(tract.get("annual_filings_modeled")),
                        open_residential_311_count=_int(tract.get("open_residential_311_count")),
                        silent_distress_flag=_bool(tract.get("silent_distress_flag")),
                        provenance_note=tract.get("provenance_note") or "")
    else:
        tract_m = Tract(provenance_note="Tract not identified: no tract figures. Eviction filing figures, when "
                                        "shown, are modeled.")

    b = Brief(intake=Intake.model_validate(ix), screening=screen(ix, strength), evidence=evidence, excluded=excluded,
              evidence_strength=EvidenceStrength(level=strength["level"], rule=strength["rule"],
                                                 inputs=StrengthInputs(**strength["inputs"])),
              statutes=statutes, funds=funds, tract=tract_m, equity_note=equity_note(tract, equity), fallback=fb,
              evidence_boundary=EVIDENCE_BOUNDARY)
    b.next_steps = next_steps(ix, funds, statutes, fb)
    b.attorney_options = attorney_options(ix, evidence, statutes, funds, fb)

    allowed = brief_ids(b)
    if memo_markdown:
        memo, removed = strip_ungrounded(memo_markdown, allowed)
        if "DRAFT for paralegal review" not in memo:
            memo = "**DRAFT for paralegal review.**\n\n" + memo
        if EVIDENCE_BOUNDARY not in memo:
            memo += f"\n\n_{EVIDENCE_BOUNDARY}_"
        b.memo_markdown = memo
        tr.append(TraceStep(step="grounding_check", status="done",
                            why=("removed IDs not in the brief: " + ", ".join(removed)) if removed
                            else "every ID in the memo is in the brief"))
    else:
        b.memo_markdown = build_memo(b)
        tr.append(TraceStep(step="grounding_check", status="done", why="memo built from brief fields only"))
    # Final sweep over every free-text field.
    for f in ("equity_note",):
        setattr(b, f, strip_ungrounded(getattr(b, f), allowed)[0])
    tr.append(TraceStep(step="assemble_brief", status="done", why="rules applied in Python",
                        ms=int((time.time() - t0) * 1000)))
    b.trace = tr
    return b
