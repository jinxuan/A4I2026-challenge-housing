"""Check sql/out/tracts.geojson, the static map layer for the front end.

Run: python3 sql/checks/check_tracts_geojson.py [path]
Exits non-zero on the first failed check.
"""
import json
import sys

PATH = sys.argv[1] if len(sys.argv) > 1 else "sql/out/tracts.geojson"
PROPS = {
    "census_tract_geoid",
    "severe_rent_burden_rate",
    "open_residential_311_count",
    "silent_distress_flag",
}

raw = open(PATH, encoding="utf-8").read()
assert "audit_" not in raw, "file contains the string audit_"
fc = json.loads(raw)
assert fc["type"] == "FeatureCollection", "not a FeatureCollection"
feats = fc["features"]
assert len(feats) == 168, f"expected 168 features, got {len(feats)}"

geoids = set()
for f in feats:
    p = f["properties"]
    assert set(p) == PROPS, f"unexpected properties: {sorted(p)}"
    g = p["census_tract_geoid"]
    assert isinstance(g, str) and len(g) == 11 and g.isdigit(), f"bad GEOID {g!r}"
    assert g.startswith("36"), f"GEOID {g} is not in New York State"
    geoids.add(g)
    assert f["geometry"]["type"] in ("Polygon", "MultiPolygon"), f"{g}: geometry {f['geometry']['type']}"
    r = p["severe_rent_burden_rate"]
    assert r is None or 0 <= r <= 1, f"{g}: rate {r}"
    assert isinstance(p["open_residential_311_count"], int), f"{g}: count not int"
    assert isinstance(p["silent_distress_flag"], bool), f"{g}: flag not bool"

assert len(geoids) == 168, "duplicate GEOIDs"
silent = sum(f["properties"]["silent_distress_flag"] for f in feats)
assert silent == 45, f"expected 45 silent tracts, got {silent}"
open311 = sum(f["properties"]["open_residential_311_count"] for f in feats)
assert open311 == 165, f"expected 165 open residential 311s, got {open311}"
no311 = sum(f["properties"]["open_residential_311_count"] == 0 for f in feats)
assert no311 == 130, f"expected 130 tracts with no open residential 311, got {no311}"
# Scenario tracts must be on the map.
for g in ("36005040502", "36081086500", "36061026100"):
    assert g in geoids, f"scenario tract {g} missing"

print(f"tracts.geojson: all checks passed ({len(feats)} features, {silent} silent)")
