#!/usr/bin/env bash
set -e

PROJECT="scaly-scrapper"
REGION="europe-west1"
SERVICE="epiplace-frontend"
FRONTEND_DIR="$(dirname "$0")/../frontend"

echo "==> Deploying frontend to Cloud Run (build happens in the cloud)..."
cd "$FRONTEND_DIR"

gcloud run deploy "$SERVICE" \
  --source . \
  --project "$PROJECT" \
  --region "$REGION" \
  --allow-unauthenticated \
  --port 8080 \
  --quiet

echo ""
echo "==> Getting service URL..."
URL=$(gcloud run services describe "$SERVICE" \
  --project "$PROJECT" \
  --region "$REGION" \
  --format "value(status.url)")

echo ""
echo "✓ Frontend deployed!"
echo "  URL: $URL"
echo ""
echo "Next steps:"
echo "  1. Update terraform/terraform.tfvars: frontend_url = \"$URL/\""
echo "  2. Run: cd ../terraform && terraform apply"
echo "  3. Add $URL/callback to Discord OAuth2 redirects"
