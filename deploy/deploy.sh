#!/usr/bin/env bash
# Deploys NY Bridgeway to Cloud Run as one service (frontend + agents + data MCP server).
# Run from the repository root in Cloud Shell:
#
#   bash deploy/deploy.sh
#
# Settings (environment variables, all optional):
#   PROJECT                 default: the gcloud project
#   REGION                  default: us-central1
#   SERVICE                 default: ny-bridgeway
#   BRIDGEWAY_MODEL         default: gemini-2.5-flash
#   LIVE_TRANSCRIBE_MODEL   a Live-capable model id; unset = browser captions only
#   MODEL_LOCATION          default: same as REGION
#   PUBLIC                  default: true (anyone with the URL can open it); false = private
source "$(dirname "$0")/common.sh"

bash "$(dirname "$0")/preflight.sh"

say "Enabling Google Cloud APIs"
gcloud services enable run.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com aiplatform.googleapis.com bigquery.googleapis.com \
  iam.googleapis.com --project "$PROJECT"
ok "APIs enabled"

say "Service account: $SA_EMAIL"
if ! gcloud iam service-accounts describe "$SA_EMAIL" --project "$PROJECT" >/dev/null 2>&1; then
  gcloud iam service-accounts create "$SA_NAME" --project "$PROJECT" \
    --display-name "NY Bridgeway (Cloud Run)"
  sleep 10 # a new account takes a moment before it can be granted roles
fi
# Call Gemini on Vertex AI; run read-only BigQuery jobs; use the embedding connection.
for role in roles/aiplatform.user roles/bigquery.jobUser roles/bigquery.dataViewer \
            roles/bigquery.connectionUser; do
  gcloud projects add-iam-policy-binding "$PROJECT" \
    --member "serviceAccount:$SA_EMAIL" --role "$role" --condition=None --quiet >/dev/null
  ok "$role"
done

say "Building and deploying (this takes several minutes)"
env_vars="GOOGLE_GENAI_USE_VERTEXAI=TRUE,GOOGLE_CLOUD_PROJECT=$PROJECT,GOOGLE_CLOUD_LOCATION=$MODEL_LOCATION,BIGQUERY_PROJECT=$PROJECT,BRIDGEWAY_MODEL=$BRIDGEWAY_MODEL"
if [ -n "$LIVE_TRANSCRIBE_MODEL" ]; then env_vars="$env_vars,LIVE_TRANSCRIBE_MODEL=$LIVE_TRANSCRIBE_MODEL"; fi

args=(
  run deploy "$SERVICE"
  --project "$PROJECT" --region "$REGION" --source .
  --service-account "$SA_EMAIL"
  # One always-on instance: ADK sessions live in memory, so every request must reach it.
  --min-instances 1 --max-instances 1
  --memory 1Gi --cpu 1
  # The live transcription WebSocket stays open for a whole intake.
  --timeout 3600
  --set-env-vars "$env_vars"
  --quiet
)
if [ "$PUBLIC" = "true" ]; then args+=(--allow-unauthenticated); else args+=(--no-allow-unauthenticated); fi
gcloud "${args[@]}"

URL="$(service_url)"
say "Deployed"
echo "  App:     $URL"
echo "  Agents:  $URL/list-apps"
if [ "$PUBLIC" != "true" ]; then
  echo "  The service is private. Open it through a proxy:"
  echo "    gcloud run services proxy $SERVICE --project $PROJECT --region $REGION --port 8080"
  echo "  then use Cloud Shell's Web Preview on port 8080."
fi
echo
echo "  Check it:   bash deploy/smoke-test.sh"
echo "  Logs:       bash deploy/logs.sh"
echo "  Remove it:  bash deploy/teardown.sh"
