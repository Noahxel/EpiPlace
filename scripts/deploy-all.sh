#!/usr/bin/env bash
set -e

PROJECT="scaly-scrapper"
REGION="europe-west1"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

echo "╔══════════════════════════════════════╗"
echo "║       EpiPlace — Full Deploy         ║"
echo "╚══════════════════════════════════════╝"

# ── 1. Deploy backend (Terraform: functions + infra) ─────────────────────────
echo ""
echo "▶ [1/2] Deploying backend via Terraform..."
cd "$ROOT/terraform"
terraform apply -auto-approve
echo "✓ Backend deployed."

# ── 2. Deploy frontend (Cloud Run) ───────────────────────────────────────────
echo ""
echo "▶ [2/2] Deploying frontend to Cloud Run..."
cd "$ROOT/frontend"
gcloud run deploy epiplace-frontend \
  --source . \
  --project "$PROJECT" \
  --region "$REGION" \
  --allow-unauthenticated \
  --port 8080 \
  --quiet

FRONTEND_URL=$(gcloud run services describe epiplace-frontend \
  --project "$PROJECT" \
  --region "$REGION" \
  --format "value(status.url)")

echo "✓ Frontend deployed at: $FRONTEND_URL"

# ── Summary ───────────────────────────────────────────────────────────────────
GATEWAY_URL=$(cd "$ROOT/terraform" && terraform output -raw api_gateway_url 2>/dev/null || echo "see terraform output")

echo ""
echo "╔══════════════════════════════════════════════════════════╗"
echo "║ Deploy complete!                                         ║"
echo "╠══════════════════════════════════════════════════════════╣"
echo "║ API Gateway : $GATEWAY_URL"
echo "║ Frontend    : $FRONTEND_URL"
echo "╠══════════════════════════════════════════════════════════╣"
echo "║ Checklist:                                               ║"
echo "║  □ Update terraform.tfvars frontend_url if changed       ║"
echo "║  □ Add $FRONTEND_URL/callback to Discord OAuth2 redirects"
echo "║  □ Set Discord interactions endpoint: $GATEWAY_URL/discord"
echo "╚══════════════════════════════════════════════════════════╝"
