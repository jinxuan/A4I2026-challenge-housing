#!/usr/bin/env bash
# Copy the agent lane's fixtures (agent/fixtures/scenario_*.json) next to ours.
# Fixture mode loads scenario_<l>.json first, then <L>.json, then brief-<L>.json.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
src="$here/../../agent/fixtures"
shopt -s nullglob
files=("$src"/scenario_*.json)
if [ ${#files[@]} -eq 0 ]; then echo "no scenario_*.json in $src" >&2; exit 1; fi
cp "${files[@]}" "$here/"
echo "synced ${#files[@]} fixtures into $here"
