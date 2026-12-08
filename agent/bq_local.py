"""Local stand-in for the MCP Toolbox, used only when TOOLBOX_URL is unset (local dev and tests).

Executes the exact SQL statements from mcp/tools.yaml through the BigQuery REST API with the
caller's gcloud ADC credentials. The deployed agent always talks to before-monday-toolbox.
"""
from __future__ import annotations

import os
import re
from pathlib import Path

import google.auth
import google.auth.transport.requests
import httpx

PROJECT = os.environ.get("GOOGLE_CLOUD_PROJECT", "qwiklabs-gcp-00-a2d013133036")
TOOLS_YAML = Path(__file__).resolve().parent.parent / "mcp" / "tools.yaml"


def _statements() -> dict[str, str]:
    text = TOOLS_YAML.read_text()
    out = {}
    for m in re.finditer(r"^  (\w+):\n    kind: bigquery-sql\n(.*?)\n    statement: \|\n(.*?)(?=\n\n|\ntoolsets:|\Z)",
                         text, re.S | re.M):
        out[m.group(1)] = "\n".join(l[6:] for l in m.group(3).splitlines())
    return out


_STMTS: dict[str, str] | None = None
_CREDS = None


def _token() -> str:
    global _CREDS
    if _CREDS is None:
        _CREDS, _ = google.auth.default(scopes=["https://www.googleapis.com/auth/bigquery"])
    if not _CREDS.valid:
        _CREDS.refresh(google.auth.transport.requests.Request())
    return _CREDS.token


def _cast(v, t):
    if v is None:
        return None
    if t in ("INTEGER", "INT64"):
        return int(v)
    if t in ("FLOAT", "FLOAT64", "NUMERIC"):
        return float(v)
    if t in ("BOOLEAN", "BOOL"):
        return v == "true"
    return v


def run_tool(name: str, **params) -> list[dict]:
    global _STMTS
    _STMTS = _STMTS or _statements()
    body = {
        "query": _STMTS[name], "useLegacySql": False, "location": "US", "timeoutMs": 60000,
        "parameterMode": "NAMED",
        "queryParameters": [{"name": k, "parameterType": {"type": "STRING"}, "parameterValue": {"value": str(v)}}
                            for k, v in params.items()],
    }
    r = httpx.post(f"https://bigquery.googleapis.com/bigquery/v2/projects/{PROJECT}/queries", json=body,
                   headers={"Authorization": f"Bearer {_token()}"}, timeout=90)
    r.raise_for_status()
    j = r.json()
    fields = j.get("schema", {}).get("fields", [])
    return [{f["name"]: _cast(c.get("v"), f["type"]) for f, c in zip(fields, row["f"])} for row in j.get("rows", [])]
