#!/usr/bin/env bash
# Deploy MCP Toolbox for Databases as before-monday-toolbox (check #6). Run from the repo root.
set -euo pipefail
PROJECT=qwiklabs-gcp-00-a2d013133036
REGION=us-central1
SA=678632483372-compute@developer.gserviceaccount.com
IMAGE=us-central1-docker.pkg.dev/database-toolbox/toolbox/toolbox:latest
if gcloud secrets describe before-monday-toolbox-tools --project $PROJECT >/dev/null 2>&1; then
  gcloud secrets versions add before-monday-toolbox-tools --data-file=mcp/tools.yaml --project $PROJECT
else
  gcloud secrets create before-monday-toolbox-tools --data-file=mcp/tools.yaml --project $PROJECT
fi
gcloud secrets add-iam-policy-binding before-monday-toolbox-tools --project $PROJECT \
  --member="serviceAccount:$SA" --role=roles/secretmanager.secretAccessor >/dev/null
gcloud run deploy before-monday-toolbox --project $PROJECT --region $REGION --image $IMAGE \
  --service-account $SA --set-secrets "/app/tools.yaml=before-monday-toolbox-tools:latest" \
  --args="--config=/app/tools.yaml,--address=0.0.0.0,--port=8080,--enable-api" \
  --min-instances=1 --allow-unauthenticated
echo "TOOLBOX_URL=$(gcloud run services describe before-monday-toolbox --project $PROJECT --region $REGION --format='value(status.url)')"
