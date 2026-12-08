#!/usr/bin/env bash
# Deploy the ADK agent as before-monday-agent (check #5). Run from agent/. Needs TOOLBOX_URL set.
set -euo pipefail
: "${TOOLBOX_URL:?set TOOLBOX_URL to the before-monday-toolbox URL}"
PROJECT=qwiklabs-gcp-00-a2d013133036
REGION=us-central1
gcloud run deploy before-monday-agent --project $PROJECT --region $REGION --source . \
  --min-instances=1 --allow-unauthenticated --memory 1Gi \
  --set-env-vars "TOOLBOX_URL=$TOOLBOX_URL,GOOGLE_GENAI_USE_VERTEXAI=TRUE,GOOGLE_CLOUD_PROJECT=$PROJECT,GOOGLE_CLOUD_LOCATION=us-central1"
