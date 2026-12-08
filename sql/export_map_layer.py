"""Run sql/06_map_layer.sql and write sql/out/tracts.geojson.

Run from the repo root: python3 sql/export_map_layer.py
Then check:            python3 sql/checks/check_tracts_geojson.py
"""
import json
import pathlib
import subprocess

PROJECT = "qwiklabs-gcp-00-a2d013133036"
ROOT = pathlib.Path(__file__).resolve().parent
SQL = (ROOT / "06_map_layer.sql").read_text()
OUT = ROOT / "out" / "tracts.geojson"

# The SQL goes on stdin: a leading "--" comment would be parsed as a flag.
proc = subprocess.run(
    ["bq", f"--project_id={PROJECT}", "query", "--use_legacy_sql=false",
     "--format=json", "--max_rows=1000"],
    input=SQL, capture_output=True, text=True, check=True,
)
# bq prints a urllib3 warning on stdout; the JSON array starts at the first '['.
rows = json.loads(proc.stdout[proc.stdout.index("[{"):])

features = []
for r in rows:
    rate = r["severe_rent_burden_rate"]
    features.append({
        "type": "Feature",
        "geometry": json.loads(r["geometry_geojson"]),
        "properties": {
            "census_tract_geoid": r["census_tract_geoid"],
            "severe_rent_burden_rate": None if rate is None else float(rate),
            "open_residential_311_count": int(r["open_residential_311_count"]),
            "silent_distress_flag": r["silent_distress_flag"] in (True, "true"),
        },
    })

OUT.parent.mkdir(exist_ok=True)
OUT.write_text(json.dumps({"type": "FeatureCollection", "features": features},
                          separators=(",", ":")))
print(f"wrote {OUT} ({len(features)} features, {OUT.stat().st_size // 1024} KiB)")
