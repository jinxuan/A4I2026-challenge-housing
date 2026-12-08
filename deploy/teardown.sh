#!/usr/bin/env bash
# Removes what deploy.sh created: the Cloud Run service and its service account.
#   bash deploy/teardown.sh
source "$(dirname "$0")/common.sh"

echo "This deletes Cloud Run service '$SERVICE' in $PROJECT ($REGION) and service account $SA_EMAIL."
read -r -p "Type the service name to confirm: " answer
if [ "$answer" != "$SERVICE" ]; then echo "Cancelled."; exit 1; fi

gcloud run services delete "$SERVICE" --project "$PROJECT" --region "$REGION" --quiet || true
for role in roles/aiplatform.user roles/bigquery.jobUser roles/bigquery.dataViewer \
            roles/bigquery.connectionUser; do
  gcloud projects remove-iam-policy-binding "$PROJECT" \
    --member "serviceAccount:$SA_EMAIL" --role "$role" --condition=None --quiet >/dev/null 2>&1 || true
done
gcloud iam service-accounts delete "$SA_EMAIL" --project "$PROJECT" --quiet || true
echo "Removed. The container images built by Cloud Build remain in Artifact Registry"
echo "(repository 'cloud-run-source-deploy'); delete that repository to remove them too."
