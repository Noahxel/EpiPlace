# EpiPlace

Collaborative Pixel Canvas via Discord & Web — fully serverless on Google Cloud Platform.

Inspired by Reddit's r/place. Users draw pixels on a shared canvas via Discord slash commands and a React web interface.

## Architecture

```
┌──────────────┐     ┌──────────────┐
│  Discord Bot │     │   Web App    │
│(Interactions)│     │(React+PixiJS)│
└──────┬───────┘     └──────┬───────┘
       │                    │
       ▼                    ▼
┌──────────────────────────────────┐
│         GCP API Gateway          │
└──────┬───────────────────┬───────┘
       │                   │
       ▼                   ▼
┌──────────────┐   ┌──────────────┐   ┌──────────────┐   ┌──────────────┐
│discord-proxy │   │  web-proxy   │   │ auth-handler │   │canvas-reader │
│ (Cloud Func) │   │ (Cloud Func) │   │ (Cloud Func) │   │ (Cloud Func) │
└──────┬───────┘   └──────┬───────┘   └──────────────┘   └──────────────┘
       │                  │
       ▼                  ▼
┌──────────────────────────────────┐
│          Google Pub/Sub          │
│  discord-events │ pixel-events  │
│  snapshot-events                 │
└──────┬──────────┬───────┬───────┘
       │          │       │
       ▼          ▼       ▼
┌────────────┐┌────────┐┌──────────┐
│discord-    ││pixel-  ││snapshot- │
│worker      ││worker  ││worker    │
└──────┬─────┘└───┬────┘└────┬─────┘
       │          │          │
       ▼          ▼          ▼
┌──────────────────────────────┐   ┌──────────────┐
│  Firestore (chunks,          │   │Cloud Storage │
│  sessions, rate_limits,      │   │ (snapshots)  │
│  user_sessions)              │   └──────────────┘
└──────────────────────────────┘
```

## Project Structure

```
├── frontend/              # React + Vite + PixiJS web application
├── functions/
│   ├── discord-proxy/     # Receives Discord interactions, publishes to Pub/Sub
│   ├── web-proxy/         # Receives web API calls, publishes to Pub/Sub
│   ├── pixel-worker/      # Consumes pixel events, validates rate limits, writes Firestore
│   ├── discord-worker/    # Processes Discord commands, responds via Discord API
│   ├── snapshot-worker/   # Generates canvas images, stores in Cloud Storage
│   ├── canvas-reader/     # HTTP: reads canvas state from Firestore (auth required)
│   └── auth-handler/      # Discord OAuth2 authentication
├── shared/                # Shared TypeScript types and constants
├── terraform/             # Infrastructure as Code (GCP)
├── scripts/               # Utility scripts (deploy, command registration)
├── docs/                  # Architecture documentation
└── test.sh                # End-to-end test script
```

## Tech Stack

| Component     | Technology                                      |
| ------------- | ----------------------------------------------- |
| Frontend      | React 19, TypeScript, Vite, PixiJS              |
| Compute       | GCP Cloud Functions 2nd Gen (via Cloud Run)     |
| API           | GCP API Gateway (OpenAPI 2.0)                   |
| Messaging     | Google Pub/Sub                                  |
| Database      | Firestore (Native mode)                         |
| Storage       | Cloud Storage                                   |
| Auth          | Discord OAuth2 + session tokens (Firestore)     |
| Secrets       | GCP Secret Manager                              |
| IaC           | Terraform                                       |
| Monitoring    | Cloud Logging, Cloud Monitoring, Cloud Trace    |

## Prerequisites

- Node.js >= 20
- Google Cloud SDK (`gcloud`)
- Terraform >= 1.5
- A GCP project with billing enabled
- A Discord application (bot) with slash commands registered

## Setup

### 1. Clone and install dependencies

```bash
git clone <repo-url>
cd EpiPlace
npm run install:all
```

### 2. Configure GCP

```bash
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
gcloud auth application-default login
```

### 3. Configure Terraform

```bash
cd terraform
cp terraform.tfvars.example terraform.tfvars
# Edit terraform.tfvars with your project_id, region, discord secrets, etc.
terraform init
terraform apply
```

### 4. Register Discord slash commands

```bash
DISCORD_APP_ID=xxx DISCORD_BOT_TOKEN=xxx node scripts/register-commands.mjs
```

Set the Discord interactions endpoint URL to:
`https://<api-gateway-url>/discord`

### 5. Deploy frontend

```bash
./scripts/deploy-frontend.sh
# Then update terraform.tfvars frontend_url with the printed URL and re-apply terraform
```

Or deploy everything at once:

```bash
./scripts/deploy-all.sh
```

### 6. Run frontend locally

```bash
# Set VITE_API_GATEWAY_URL in frontend/.env
npm run dev:frontend
```

## Testing

Run the end-to-end test suite (requires an active session):

```bash
TOKEN=<your-session-token> ./test.sh
```

Tests cover:
- Canvas-reader authentication (401 without token, 200 with valid token)
- `/canvas/ratelimit` uses session userId (no query param needed)
- Incremental `/canvas/changes` returns the correct chunk after a draw
- Empty incremental response when querying a future timestamp

## Data Model

### Firestore Collections

- **`chunks`**: Pixel data organized by 64×64 chunks
  - Document ID: `chunk_{chunkX}_{chunkY}`
  - Fields: `pixels.{localX}_{localY}` → `{ color, userId, username, updatedAt }`, `lastModified` (server timestamp, used for incremental polling)

- **`sessions`**: Canvas session state
  - Document ID: `current`
  - Fields: `status` (active / paused / stopped), `createdAt`, `updatedAt`

- **`rate_limits`**: Per-user cooldown
  - Document ID: `{userId}`
  - Field: `lastPlaceTime` (ms timestamp)

- **`user_sessions`**: Web auth sessions (7-day expiry)
  - Document ID: `{sessionToken}`
  - Fields: `userId`, `username`, `avatar`, `createdAt`, `expiresAt`

## Event Flow

1. **Discord/Web** → API Gateway → Proxy function (acknowledges request immediately)
2. Proxy → **Pub/Sub** topic (`discord-events` / `pixel-events`)
3. Worker function → validate, process, write to **Firestore**
4. For Discord: worker edits original interaction response via Discord webhook API
5. For Web: frontend polls `canvas-reader` every 3 s; uses `/canvas/changes?since=<ISO8601>` for incremental updates anchored to server-side `pixel.updatedAt` timestamps (avoids client clock skew)

## Monitoring

- **Cloud Trace**: HTTP functions emit traces automatically (IAM `cloudtrace.agent` on each function SA)
- **Cloud Monitoring dashboard**: request rate, 5xx error rate, request latency p99, Pub/Sub undelivered message count
- **Alert policies**: 5xx error rate > 5/min, Pub/Sub message age > 30 s
- All accessible at: [GCP Console → Monitoring](https://console.cloud.google.com/monitoring)

## Authors

Lucas Holczinger and Noah Le Veve, Epitech project.
