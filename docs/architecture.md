# EpiPlace — Architecture

## Overview

EpiPlace is a fully serverless, event-driven collaborative pixel canvas on **Google Cloud Platform**, inspired by Reddit's r/place. Users draw pixels via Discord slash commands or a React web interface. All traffic flows through an API Gateway, and all workloads are asynchronous via Pub/Sub.

---

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                        PUBLIC CLIENTS                           │
│                                                                 │
│   Discord App                          Web Browser             │
│  (slash commands)                  (React + PixiJS)            │
└──────────┬──────────────────────────────────┬───────────────────┘
           │ HTTPS POST /discord              │ HTTPS /draw, /auth, /canvas
           ▼                                  ▼
┌─────────────────────────────────────────────────────────────────┐
│                     GCP API GATEWAY                             │
│              (OpenAPI spec, HTTPS, routing, IAM)                │
└────┬──────────────┬──────────────┬──────────────┬──────────────┘
     │              │              │              │
     ▼              ▼              ▼              ▼
┌─────────┐  ┌──────────┐  ┌────────────┐  ┌──────────────┐
│ discord │  │   web    │  │    auth    │  │    canvas    │
│  proxy  │  │  proxy   │  │  handler   │  │    reader    │
│(CF HTTP)│  │(CF HTTP) │  │ (CF HTTP)  │  │  (CF HTTP)   │
└────┬────┘  └────┬─────┘  └─────┬──────┘  └──────┬───────┘
     │            │              │                 │
     │ verify     │ validate     │ Discord          │ read-only
     │ Ed25519    │ Bearer token │ OAuth2           │ Firestore
     │ sig        │ + cooldown   │ session mgmt     │ (auth required)
     ▼            ▼              ▼                 ▼
  Pub/Sub      Pub/Sub        Firestore         Firestore
discord-events pixel-events  user_sessions      chunks
     │            │                             sessions
     │            │                             rate_limits
     ▼            ▼
┌──────────────┐  ┌──────────────┐
│   discord    │  │    pixel     │
│   worker     │  │    worker    │
│ (CF Pub/Sub) │  │ (CF Pub/Sub) │
└──────┬───────┘  └──────┬───────┘
       │                 │
       │  /draw → publish│ atomic Firestore
       │  to pixel-events│ transaction
       │                 │ (rate limit + write
       │  /session →     │  + lastModified)
       │  Firestore      ▼
       │            Firestore
       │             chunks
       │
       │  /snapshot →
       ▼
    Pub/Sub
  snapshot-events
       │
       ▼
┌──────────────┐        ┌──────────────────┐
│   snapshot   │──PNG──▶│  Cloud Storage   │
│   worker     │        │  (snapshots      │
│ (CF Pub/Sub) │        │   bucket)        │
└──────────────┘        └──────────────────┘
       │
       │ edit Discord interaction
       ▼
   Discord API
```

---

## Components

### API Gateway
- Single public entry point for all traffic (Discord + Web)
- OpenAPI 2.0 spec defines all routes
- Dedicated service account (`api-gateway-sa`) with `roles/run.invoker` to call Cloud Functions
- Enforces HTTPS

### Cloud Functions (7 total)

| Function | Trigger | Role |
|---|---|---|
| `discord-proxy` | HTTP | Verify Ed25519 signature, acknowledge Discord interaction (type 5), publish to `discord-events` |
| `web-proxy` | HTTP | Validate Bearer session token, fast-path cooldown check, publish to `pixel-events` |
| `auth-handler` | HTTP | Discord OAuth2 flow (`/login`, `/callback`, `/me`), manage `user_sessions` in Firestore |
| `canvas-reader` | HTTP | Read-only Firestore access (Bearer auth required): chunks, session state, pixel info, rate limit, incremental changes |
| `discord-worker` | Pub/Sub (`discord-events`) | Process Discord commands: draw, canvas info, session management (admin-only), snapshot trigger |
| `pixel-worker` | Pub/Sub (`pixel-events`) | Authoritative pixel write: Firestore transaction for atomic rate-limit check + canvas update + `lastModified` timestamp |
| `snapshot-worker` | Pub/Sub (`snapshot-events`) | Generate PNG from all Firestore chunks, upload to Cloud Storage, post URL to Discord |

### Pub/Sub Topics

| Topic | Publisher | Subscriber |
|---|---|---|
| `discord-events` | `discord-proxy` | `discord-worker` |
| `pixel-events` | `discord-worker`, `web-proxy` | `pixel-worker` |
| `snapshot-events` | `discord-worker` | `snapshot-worker` |

### Firestore Collections

| Collection | Description |
|---|---|
| `chunks` | Pixel data in 64×64 chunks. Document ID: `chunk_{chunkX}_{chunkY}`. Fields: `pixels.{localX}_{localY}` → `{color, userId, username, updatedAt}`, `lastModified` (server timestamp) |
| `sessions` | Single document `current` with `status` (active/paused/stopped) |
| `rate_limits` | Per-user cooldown. Document ID: `{userId}`. Field: `lastPlaceTime` (ms timestamp) |
| `user_sessions` | Web auth sessions (7-day expiry). Document ID: `{token}`. Fields: `userId`, `username`, `expiresAt` |

### Cloud Storage
- `{project}-snapshots` — stores canvas PNG snapshots generated by `snapshot-worker`
- `{project}-function-source` — stores zipped Cloud Function source archives for Terraform deployment

---

## Data Flow

### Discord `/draw x:5 y:10 color:#FF0000`

```
Discord → API Gateway /discord
  → discord-proxy (verify Ed25519 sig, ack type 5)
  → Pub/Sub discord-events
  → discord-worker (check cooldown, publish pixel event)
  → Pub/Sub pixel-events
  → pixel-worker (Firestore transaction: rate limit + write chunk + lastModified)
  → discord-worker edits original response via Discord webhook API
```

### Web pixel draw

```
Browser → API Gateway /draw (Bearer token)
  → web-proxy (validate session, fast cooldown check)
  → Pub/Sub pixel-events
  → pixel-worker (Firestore transaction: rate limit + write chunk + lastModified)

Browser polls /canvas/changes?since=<ISO8601> every 3s
  → canvas-reader queries Firestore: chunks WHERE lastModified > since
  → returns only changed chunks
  → frontend anchors next `since` to max(pixel.updatedAt) from response
    (server-side GCP timestamp — avoids client clock skew)
```

### Discord `/snapshot`

```
Discord → API Gateway /discord
  → discord-proxy → Pub/Sub discord-events
  → discord-worker (publish snapshot event, reply "Generating...")
  → Pub/Sub snapshot-events
  → snapshot-worker (fetch all chunks, render PNG, upload to GCS)
  → edit Discord response with image URL
```

### Web login (Discord OAuth2)

```
Browser → API Gateway /auth/login
  → auth-handler (redirect to Discord OAuth2)
Discord redirects to /callback with code
  → API Gateway /auth/callback
  → auth-handler (exchange code, get user info, store session in Firestore)
  → return session token to browser
Browser stores token in localStorage
```

---

## Security

- **IAM least privilege**: each function has a dedicated service account with minimum required permissions
- **No public function invocation**: HTTP functions require `roles/run.invoker` held only by `api-gateway-sa`; Pub/Sub workers are `ALLOW_INTERNAL_ONLY`
- **Secrets in Secret Manager**: Discord public key, client secret, and bot token
- **HTTPS enforced**: API Gateway and Cloud Run enforce HTTPS
- **Ed25519 signature verification**: `discord-proxy` validates every Discord interaction signature
- **Session token auth**: all `canvas-reader` and `web-proxy` endpoints require a valid Bearer token validated against Firestore `user_sessions`

---

## Scalability

- **Infinite canvas**: pixel data stored in 64×64 chunks in Firestore — coordinates can be any integer (including negative), chunks created on demand
- **Concurrent write safety**: `pixel-worker` uses a Firestore transaction to atomically check rate limit and write pixel, preventing race conditions under concurrent load
- **Near real-time updates**: `/canvas/changes?since=` endpoint returns only modified chunks using a Firestore range query on `lastModified`; the frontend anchors the `since` value to server-side pixel timestamps so client clock skew is irrelevant
- **Auto-scaling**: Cloud Functions 2nd Gen scale to 0 and up to 10 instances automatically
- **Event-driven**: Pub/Sub buffers bursts; workers process at their own pace with retry policy

---

## Monitoring & Observability

- **Cloud Trace**: `cloudtrace.agent` IAM role granted to all HTTP function service accounts — traces emitted automatically for every request
- **Cloud Monitoring dashboard**: 4 charts — request rate, 5xx error rate, request latency p99, Pub/Sub undelivered message count
- **Alert policies**:
  - 5xx error rate > 5 per minute (configurable notification email via `alert_email` Terraform variable)
  - Pub/Sub message age > 30 s (worker processing delay)
- **Cloud Logging**: all function stdout/stderr captured automatically

---

## Infrastructure as Code

All GCP resources are managed with **Terraform** (`terraform/`):
- Pub/Sub topics and subscriptions
- Cloud Storage buckets
- Firestore database
- Secret Manager secrets
- Service accounts and IAM bindings
- Cloud Functions (source uploaded to GCS, deployed via Terraform)
- API Gateway (OpenAPI spec templated with function URLs)
- Cloud Monitoring dashboard, alert policies, and notification channel
- Cloud Trace IAM bindings
