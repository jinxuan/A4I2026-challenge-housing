#!/usr/bin/env bash
# Shared settings for the deploy scripts. Override any of these as environment variables.
set -euo pipefail

PROJECT="${PROJECT:-$(gcloud config get-value project 2>/dev/null || true)}"
REGION="${REGION:-us-central1}"
SERVICE="${SERVICE:-ny-bridgeway}"
DATASET="${DATASET:-a4i_housing}"
SA_NAME="${SA_NAME:-ny-bridgeway-run}"
BRIDGEWAY_MODEL="${BRIDGEWAY_MODEL:-gemini-2.5-flash}"
LIVE_TRANSCRIBE_MODEL="${LIVE_TRANSCRIBE_MODEL:-gemini-3.8-live}"
MODEL_LOCATION="${MODEL_LOCATION:-$REGION}"
PUBLIC="${PUBLIC:-true}"

if [ -z "$PROJECT" ] || [ "$PROJECT" = "(unset)" ]; then
  echo "No project selected. Run:  gcloud config set project <your-project-id>" >&2
  exit 1
fi
SA_EMAIL="${SA_NAME}@${PROJECT}.iam.gserviceaccount.com"

say()  { printf '\n\033[1m== %s\033[0m\n' "$*"; }
ok()   { printf '  [ok]   %s\n' "$*"; }
warn() { printf '  [warn] %s\n' "$*"; }
fail() { printf '  [FAIL] %s\n' "$*" >&2; }

service_url() {
  gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" \
    --format='value(status.url)' 2>/dev/null || true
}
