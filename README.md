# EpiPlace

Collaborative Pixel Canvas via Discord & Web — fully serverless on Google Cloud Platform.

Inspired by Reddit's r/place. Users draw pixels on a shared canvas via Discord slash commands and a React web interface.

## Architecture

```
┌──────────────┐     ┌──────────────┐
│  Discord Bot │     │   Web App    │
│ (Interactions)     │ (React+PixiJS)│
└──────┬───────┘     └──────┬───────┘
       │                    │
       ▼                    ▼
┌──────────────────────────────────┐
│         GCP API Gateway          │
└──────┬───────────────────┬───────┘
       │                   │
       ▼                   ▼
┌──────────────┐   ┌──────────────┐   ┌──────────────┐
│ discord-proxy│   │  web-proxy   │   │ auth-handler │
│ (Cloud Func) │   │ (Cloud Func) │   │ (Cloud Func) │
└──────┬───────┘   └──────┬───────┘   └──────────────┘
       │                  │
       ▼                  ▼
┌──────────────────────────────────┐
│          Google Pub/Sub          │
│  discord-events │ web-events    │
│  pixel-events    │ snapshot-events│
└──────┬──────────┬───────┬───────┘
       │          │       │
       ▼          ▼       ▼
┌────────────┐┌────────┐┌──────────┐   ┌──────────────┐
│discord-    ││pixel-  ││snapshot- │   │canvas-reader │
│worker      ││worker  ││worker    │   │(Cloud Func)  │
└──────┬─────┘└───┬────┘└────┬─────┘   └──────┬───────┘
       │          │          │                │
       ▼          ▼          ▼                ▼
┌──────────────────────────────────┐   ┌──────────────┐
│      Firestore (pixels,          │   │Cloud Storage │
│      sessions, rate_limits)      │   │ (snapshots)  │
└──────────────────────────────────┘   └──────────────┘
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
│   ├── canvas-reader/     # HTTP: reads canvas state from Firestore
│   └── auth-handler/      # Discord OAuth2 authentication
├── shared/                # Shared TypeScript types and constants
├── terraform/             # Infrastructure as Code (GCP)
├── scripts/               # Utility scripts (command registration, etc.)
└── docs/                  # Architecture diagrams
```

## Tech Stack

| Component  | Technology                         |
| ---------- | ---------------------------------- |
| Frontend   | React 19, TypeScript, Vite, PixiJS |
| Compute    | GCP Cloud Functions (2nd gen)      |
| API        | GCP API Gateway                    |
| Messaging  | Google Pub/Sub                     |
| Database   | Firestore (Native mode)            |
| Storage    | Cloud Storage                      |
| Auth       | Discord OAuth2                     |
| Secrets    | GCP Secret Manager                 |
| IaC        | Terraform                          |
| Monitoring | Cloud Logging, Cloud Monitoring    |

## Prerequisites

- Node.js >= 20
- Google Cloud SDK (`gcloud`)
- Terraform >= 1.5
- A GCP project with billing enabled
- A Discord application (bot)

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
gcloud services enable \
  cloudfunctions.googleapis.com \
  pubsub.googleapis.com \
  firestore.googleapis.com \
  apigateway.googleapis.com \
  secretmanager.googleapis.com \
  cloudbuild.googleapis.com \
  run.googleapis.com
```

### 3. Configure Terraform

```bash
cd terraform
cp terraform.tfvars.example terraform.tfvars
# Edit terraform.tfvars with your values
terraform init
terraform plan
terraform apply
```

### 4. Register Discord Commands

```bash
DISCORD_APP_ID=xxx DISCORD_BOT_TOKEN=xxx node scripts/register-commands.mjs
```

### 5. Run frontend locally

```bash
npm run dev:frontend
```

## Data Model

### Firestore Collections

- **`chunks`**: Pixel data organized by 64x64 chunks
  - Document ID: `chunk_{X}_{Y}`
  - Fields: `pixels.{localX}_{localY}` → `{ color, userId, username, updatedAt }`

- **`sessions`**: Canvas session state
  - Document ID: `current`
  - Fields: `status`, `createdAt`, `updatedAt`

- **`rate_limits`**: Per-user rate limiting
  - Document ID: `{userId}`
  - Fields: `count`, `windowStart`

- **`user_sessions`**: Web auth sessions
  - Document ID: `{sessionToken}`
  - Fields: `userId`, `username`, `avatar`, `createdAt`, `expiresAt`

## Event Flow

1. **Discord/Web** → API Gateway → Proxy function (acknowledges request)
2. Proxy → **Pub/Sub** topic (discord-events / web-events)
3. Worker function(s) → validate, process, write to **Firestore**
4. For Discord: worker edits original interaction response via Discord API
5. For Web: frontend polls canvas-reader function for fresh state
