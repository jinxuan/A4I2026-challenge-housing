"""Intake normalization, redaction and the tenant-words -> inspector-register rewrite.

Pure Python, no model calls: the LLM extracts fields from what the paralegal typed or
uploaded, and these functions normalize, redact and derive everything that is a rule
(borough from GEOID, hearing clock, urgency, hazard tags, search string).
"""
from __future__ import annotations

import re
from datetime import datetime
from zoneinfo import ZoneInfo

NY = ZoneInfo("America/New_York")

# County FIPS (first 5 chars of the tract GEOID) -> borough.
BOROUGH_BY_COUNTY = {
    "36005": "Bronx",
    "36047": "Brooklyn",
    "36061": "Manhattan",
    "36081": "Queens",
    "36085": "Staten Island",
}
FIVE_BOROUGHS = set(BOROUGH_BY_COUNTY.values())
_BOROUGH_ALIASES = {
    "bronx": "Bronx", "the bronx": "Bronx", "brooklyn": "Brooklyn", "kings": "Brooklyn",
    "manhattan": "Manhattan", "new york": "Manhattan", "queens": "Queens",
    "staten island": "Staten Island", "richmond": "Staten Island",
}

# Hazard tag -> (tenant keywords, inspector register). The register lines are copied from
# the phrasing of real HPD violation narratives in a4i_housing.complaints_scored.
HAZARD_REGISTER: dict[str, tuple[tuple[str, ...], str]] = {
    "no_heat": (("no heat", "radiator", "cold apartment", "freezing", "heating"),
                "§ 27-2029 ADMIN. CODE: PROVIDE AN ADEQUATE SUPPLY OF HEAT FOR THE ENTIRE dwelling unit"),
    "no_hot_water": (("hot water", "cold water only", "no water"),
                     "§ 27-2031 ADMIN. CODE: PROVIDE HOT WATER AT ALL HOT WATER FIXTURES IN THE ENTIRE dwelling unit"),
    "boiler": (("boiler",),
               "§ 27-2033 ADM CODE PROVIDE READY ACCESS TO BUILDINGS HEATING SYSTEM DOOR LOCKED AT BASEMENT AT BOILER ROOM"),
    "mold": (("mold", "mould", "mildew"),
             "§ 27-2017.3 HMC: TRACE AND REPAIR THE SOURCE AND ABATE THE VISIBLE MOLD CONDITION"),
    "leak": (("leak", "water damage", "dripping", "ceiling water", "flood"),
             "§ 27-2026, 2027 HMC: PROPERLY REPAIR THE SOURCE AND ABATE THE EVIDENCE OF A WATER LEAK"),
    "lead_paint": (("lead paint", "lead-based", "lead poisoning", "peeling paint", "paint chips"),
                   "§ 27-2056.6 ADM CODE - CORRECT THE LEAD-BASED PAINT HAZARD-PAINT THAT IS PEELING"),
    "gas": (("gas", "stove"),
            "§ 27-2073 ADM CODE - PROVIDE AN ADEQUATE SUPPLY OF GAS TO THE FIXTURES AT RANGE IN THE KITCHEN"),
    "plaster": (("plaster", "hole in wall", "ceiling falling", "cracked wall"),
                "§ 27-2005 ADM CODE REPAIR THE BROKEN OR DEFECTIVE PLASTERED SURFACES"),
    "carbon_monoxide": (("carbon monoxide", "co detector"),
                        "§ 27-2045 HMC REPAIR, REPLACE OR PROVIDE AN APPROVED AND OPERATIONAL CARBON MONOXIDE DETECTING DEVICE"),
    "garbage": (("garbage", "trash", "rubbish", "refuse"),
                "§ 27-2021 ADM CODE PROVIDE PROPER RECEPTACLES FOR GARBAGE AND ARRANGE FOR COLLECTION"),
}
HEALTH_HAZARDS = {"no_heat", "no_hot_water", "mold", "lead_paint", "gas", "carbon_monoxide", "boiler"}

PHOTO_CHECKLIST = {
    "mold": "Photo of the mold with a ruler or coin for scale, and the room it is in",
    "leak": "Photo of the leak source and the water damage below it; short video if it is dripping",
    "no_heat": "Photo of a thermometer reading in the apartment, with the time visible",
    "no_hot_water": "Photo or video of a thermometer under the running hot-water tap",
    "boiler": "Photo of the locked boiler-room door",
    "lead_paint": "Photo of peeling paint, close up and wide",
    "plaster": "Photo of the damaged wall or ceiling, close up and wide",
    "gas": "Photo of the stove or the posted utility notice",
    "carbon_monoxide": "Photo of the missing or broken CO detector location",
    "garbage": "Photo of the refuse accumulation and its location in the building",
}


def tag_hazards(text: str | list[str] | None) -> list[str]:
    """Map tenant words (or already-tagged hazards) onto HAZARD_REGISTER tags, in register order."""
    if not text:
        return []
    items = text if isinstance(text, list) else [text]
    blob = " ".join(str(i) for i in items).lower().replace("_", " ")
    tags = []
    for tag, (keywords, _) in HAZARD_REGISTER.items():
        if tag.replace("_", " ") in blob or any(k in blob for k in keywords):
            tags.append(tag)
    return tags


def rewrite_for_search(hazards: str | list[str]) -> dict:
    """Rewrite the tenant's words into HPD inspector register for vector search."""
    tags = tag_hazards(hazards)
    lines = [HAZARD_REGISTER[t][1] for t in tags]
    raw = hazards if isinstance(hazards, str) else "; ".join(hazards)
    query = "; ".join(lines) if lines else raw.upper()
    return {"query": query, "hazard_tags": tags}


def normalize_borough(borough: str | None, geoid: str | None) -> str | None:
    if geoid and str(geoid)[:5] in BOROUGH_BY_COUNTY:
        return BOROUGH_BY_COUNTY[str(geoid)[:5]]
    if not borough:
        return None
    return _BOROUGH_ALIASES.get(borough.strip().lower(), borough.strip())


_SUFFIX = {"ave": "Avenue", "av": "Avenue", "st": "Street", "blvd": "Boulevard", "rd": "Road", "pl": "Place",
           "pkwy": "Parkway", "dr": "Drive"}


def normalize_block(block: str | None) -> str | None:
    """Canonical block form used in the 311 data: '2700 Block Decatur Avenue'.

    Accepts '2700 block of Decatur Ave', '2700 Block Decatur Avenue, Bronx', etc. Anything that does not
    start with a house-number block is returned unchanged (stripped).
    """
    if not block:
        return None
    s = re.sub(r",?\s*new york,?\s*ny\b.*$", "", block.strip(), flags=re.I)
    s = re.sub(r",\s*(the\s+)?(bronx|brooklyn|manhattan|queens|staten island)\b.*$", "", s, flags=re.I)
    m = re.match(r"^(\d+)\s+block\s+(?:of\s+)?(.+)$", s.strip(), flags=re.I)
    if not m:
        return s.strip() or None
    words = m.group(2).replace(".", "").split()
    if words and words[-1].lower() in _SUFFIX:
        words[-1] = _SUFFIX[words[-1].lower()]
    street = " ".join(w if any(c.isdigit() for c in w) else w.capitalize() for w in words)
    return f"{m.group(1)} Block {street}"


def normalize_geoid(geoid) -> str | None:
    if geoid in (None, ""):
        return None
    g = re.sub(r"\D", "", str(geoid))
    return g.zfill(11) if g else None


def hearing_hours(hearing_at: str | None, now: datetime | None = None) -> float | None:
    if not hearing_at:
        return None
    try:
        dt = datetime.fromisoformat(hearing_at.replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=NY)
    now = now or datetime.now(NY)
    return round((dt - now).total_seconds() / 3600, 1)


def urgency(hearing_in_hours, children, hazards) -> dict:
    score, reasons = 0, []
    if hearing_in_hours is not None:
        if hearing_in_hours <= 72:
            score += 50
            reasons.append(f"Hearing in {hearing_in_hours:.0f} hours")
        elif hearing_in_hours <= 14 * 24:
            score += 25
            reasons.append(f"Hearing in {hearing_in_hours / 24:.0f} days")
    if children:
        score += 20
        reasons.append(f"{children} child(ren) in the home (tenant's account)")
    health = [h for h in hazards if h in HEALTH_HAZARDS]
    if health:
        score += 15 + 5 * min(len(health) - 1, 3)
        reasons.append("Health-related conditions reported (tenant's account): " + ", ".join(health))
    return {"score": min(score, 100), "reasons": reasons}


# ---------- redaction ----------
_REDACTIONS = [
    (re.compile(r"\b(?:apt|apartment|unit|suite|#)\s*\.?\s*[0-9]{1,4}[a-z]?\b", re.I), "[unit]"),
    (re.compile(r"\b\d{1,2}[a-z]\b(?=\s|,|$)", re.I), "[unit]"),
    (re.compile(r"\b\d{3}[-. ]?\d{3}[-. ]?\d{4}\b"), "[phone]"),
    (re.compile(r"\b[\w.+-]+@[\w-]+\.[\w.]+\b"), "[email]"),
    (re.compile(r"\b(?:Mr|Mrs|Ms|Miss|Dr)\.?\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?"), "[name]"),
    (re.compile(r"\b(?:landlord|owner|management|managed by)\s*(?:is|:)?\s+([A-Z][\w&.'-]*(?:\s+[A-Z][\w&.'-]*){0,4})"),
     "landlord [name]"),
    (re.compile(r"\b\d{2,5}\s+(?!Block\b)(?=[A-Z][a-z]+\s+(?:Ave|Avenue|St|Street|Blvd|Boulevard|Rd|Road|Pl|Place)\b)"), "[house no.] "),
]


def redact(text: str | None) -> tuple[str, list[str]]:
    """Remove unit numbers, phone, email, honorific names and landlord names. Returns text + log."""
    if not text:
        return "", []
    log = []
    out = text
    for pat, repl in _REDACTIONS:
        out, n = pat.subn(repl, out)
        if n:
            log.append(f"redacted {n} x {repl}")
    return out, log


def normalize_intake(raw: dict, now: datetime | None = None) -> dict:
    """Turn the LLM's extracted fields into the contract's intake section (dict)."""
    raw = dict(raw or {})
    notice = dict(raw.get("notice") or {})
    household = dict(raw.get("household") or {})
    geoid = normalize_geoid(raw.get("census_tract_geoid"))
    hazards_in = raw.get("hazards") or []
    hazards = tag_hazards(hazards_in) or [str(h) for h in hazards_in]
    hearing_at = raw.get("hearing_at") or None
    hih = hearing_hours(hearing_at, now)
    if hih is None and raw.get("hearing_in_hours") not in (None, ""):
        hih = float(raw["hearing_in_hours"])
    band = household.get("income_band") or "unknown"
    if band not in ("le_200_fpl", "gt_200_fpl", "unknown"):
        band = "unknown"
    residential = household.get("residential", True)
    summary, _ = redact(raw.get("summary") or "")
    block = raw.get("block_address") or None
    if block:
        block, _ = redact(block)
        block = normalize_block(block)
    children = household.get("children")
    days = notice.get("days_given")
    return {
        "summary": summary,
        "block_address": block,
        "census_tract_geoid": geoid,
        "borough": normalize_borough(raw.get("borough"), geoid),
        "hearing_at": hearing_at,
        "hearing_in_hours": hih,
        "notice": {
            "type": (notice.get("type") or None),
            "served_on": notice.get("served_on") or None,
            "days_given": int(days) if days not in (None, "") else None,
            "rent_owed_usd": float(notice["rent_owed_usd"]) if notice.get("rent_owed_usd") not in (None, "") else None,
        },
        "hazards": hazards,
        "household": {
            "children": int(children) if children not in (None, "") else None,
            "income_band": band,
            "residential": residential if residential in (True, False, None) else True,
        },
        "urgency": urgency(hih, children, hazards),
    }
