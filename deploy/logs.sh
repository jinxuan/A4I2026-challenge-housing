#!/usr/bin/env bash
# Shows recent logs of the deployed service.   bash deploy/logs.sh [lines]
source "$(dirname "$0")/common.sh"
gcloud run services logs read "$SERVICE" --project "$PROJECT" --region "$REGION" --limit "${1:-100}"
