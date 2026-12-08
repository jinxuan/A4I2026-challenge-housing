#!/usr/bin/env bash
# Checks everything the deployment depends on. Changes nothing.
#   bash deploy/preflight.sh
source "$(dirname "$0")/common.sh"

problems=0
say "Project and account"
ok "project: $PROJECT   region: $REGION   service: $SERVICE"
if gcloud projects describe "$PROJECT" --format='value(projectId)' >/dev/null 2>&1; then
  ok "you can read the project"
else
  fail "cannot read project $PROJECT with the current account"; problems=$((problems + 1))
fi

say "Repository layout"
for f in Dockerfile deploy/main.py deploy/start.sh mcp/tools.yaml frontend/package.json \
         agent-samples/bridgeway_agent/agent.py agent-samples/live_transcriber/agent.py; do
  if [ -f "$f" ]; then ok "$f"; else fail "$f is missing (run this from the repository root)"; problems=$((problems + 1)); fi
done

say "BigQuery data ($DATASET)"
if bq --project_id "$PROJECT" show --format=none "$DATASET" >/dev/null 2>&1; then
  ok "dataset $DATASET exists"
  for t in municipal_311_housing_complaints municipal_housing_ordinance_statutes \
           rental_relief_program_bulletins tract_context; do
    if bq --project_id "$PROJECT" show --format=none "$DATASET.$t" >/dev/null 2>&1; then ok "$t"
    else warn "$DATASET.$t not found: the tool that reads it will return an error"; fi
  done
  if bq --project_id "$PROJECT" show --format=none --routine "$DATASET.search_complaints" >/dev/null 2>&1; then
    ok "search_complaints (table function)"
  else
    warn "$DATASET.search_complaints not found: search_block_evidence will return an error"
  fi
else
  warn "dataset $DATASET not found in $PROJECT: the app will deploy, but the data tools will fail"
fi

say "Models"
ok "brief agent model: $BRIDGEWAY_MODEL (location $MODEL_LOCATION)"
if [ -n "$LIVE_TRANSCRIBE_MODEL" ]; then
  ok "live transcription model: $LIVE_TRANSCRIBE_MODEL"
else
  warn "LIVE_TRANSCRIBE_MODEL is not set: recordings will use browser captions (Chrome, Edge, Safari)"
fi

echo
if [ "$problems" -gt 0 ]; then
  echo "Preflight found $problems blocking problem(s). Fix them, then run it again." >&2
  exit 1
fi
echo "Preflight passed. Warnings above do not block the deployment."
