terraform {
  required_version = ">= 1.5"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 5.0"
    }
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

# ─── Pub/Sub Topics ──────────────────────────────────────────────────────────

resource "google_pubsub_topic" "discord_events" {
  name = "discord-events"
}

resource "google_pubsub_topic" "web_events" {
  name = "web-events"
}

resource "google_pubsub_topic" "pixel_events" {
  name = "pixel-events"
}

resource "google_pubsub_topic" "snapshot_events" {
  name = "snapshot-events"
}

# ─── Cloud Storage ───────────────────────────────────────────────────────────

resource "google_storage_bucket" "snapshots" {
  name                        = "${var.project_id}-snapshots"
  location                    = var.region
  uniform_bucket_level_access = true
  force_destroy               = true
}

resource "google_storage_bucket" "function_source" {
  name                        = "${var.project_id}-function-source"
  location                    = var.region
  uniform_bucket_level_access = true
  force_destroy               = true
}

# ─── Firestore Database ─────────────────────────────────────────────────────

resource "google_firestore_database" "default" {
  name        = "(default)"
  location_id = var.region
  type        = "FIRESTORE_NATIVE"
}

# ─── Secret Manager ──────────────────────────────────────────────────────────

resource "google_secret_manager_secret" "discord_public_key" {
  secret_id = "discord-public-key"
  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_version" "discord_public_key" {
  secret      = google_secret_manager_secret.discord_public_key.id
  secret_data = var.discord_public_key
}

resource "google_secret_manager_secret" "discord_client_secret" {
  secret_id = "discord-client-secret"
  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_version" "discord_client_secret" {
  secret      = google_secret_manager_secret.discord_client_secret.id
  secret_data = var.discord_client_secret
}

resource "google_secret_manager_secret" "discord_bot_token" {
  secret_id = "discord-bot-token"
  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_version" "discord_bot_token" {
  secret      = google_secret_manager_secret.discord_bot_token.id
  secret_data = var.discord_bot_token
}

# ─── Service Accounts (Least Privilege) ──────────────────────────────────────

resource "google_service_account" "discord_proxy_sa" {
  account_id   = "discord-proxy-sa"
  display_name = "Discord Proxy Function SA"
}

resource "google_service_account" "web_proxy_sa" {
  account_id   = "web-proxy-sa"
  display_name = "Web Proxy Function SA"
}

resource "google_service_account" "pixel_worker_sa" {
  account_id   = "pixel-worker-sa"
  display_name = "Pixel Worker Function SA"
}

resource "google_service_account" "discord_worker_sa" {
  account_id   = "discord-worker-sa"
  display_name = "Discord Worker Function SA"
}

resource "google_service_account" "snapshot_worker_sa" {
  account_id   = "snapshot-worker-sa"
  display_name = "Snapshot Worker Function SA"
}

resource "google_service_account" "canvas_reader_sa" {
  account_id   = "canvas-reader-sa"
  display_name = "Canvas Reader Function SA"
}

resource "google_service_account" "auth_handler_sa" {
  account_id   = "auth-handler-sa"
  display_name = "Auth Handler Function SA"
}

# ─── IAM Bindings ────────────────────────────────────────────────────────────

# Discord proxy: can publish to discord-events topic
resource "google_pubsub_topic_iam_member" "discord_proxy_publish" {
  topic  = google_pubsub_topic.discord_events.name
  role   = "roles/pubsub.publisher"
  member = "serviceAccount:${google_service_account.discord_proxy_sa.email}"
}

# Web proxy: can publish to web-events topic
resource "google_pubsub_topic_iam_member" "web_proxy_publish" {
  topic  = google_pubsub_topic.web_events.name
  role   = "roles/pubsub.publisher"
  member = "serviceAccount:${google_service_account.web_proxy_sa.email}"
}

# Pixel worker: can read/write Firestore
resource "google_project_iam_member" "pixel_worker_firestore" {
  project = var.project_id
  role    = "roles/datastore.user"
  member  = "serviceAccount:${google_service_account.pixel_worker_sa.email}"
}

# Discord worker: can read/write Firestore + publish to pixel-events and snapshot-events
resource "google_project_iam_member" "discord_worker_firestore" {
  project = var.project_id
  role    = "roles/datastore.user"
  member  = "serviceAccount:${google_service_account.discord_worker_sa.email}"
}

resource "google_pubsub_topic_iam_member" "discord_worker_publish_pixel" {
  topic  = google_pubsub_topic.pixel_events.name
  role   = "roles/pubsub.publisher"
  member = "serviceAccount:${google_service_account.discord_worker_sa.email}"
}

resource "google_pubsub_topic_iam_member" "discord_worker_publish_snapshot" {
  topic  = google_pubsub_topic.snapshot_events.name
  role   = "roles/pubsub.publisher"
  member = "serviceAccount:${google_service_account.discord_worker_sa.email}"
}

# Snapshot worker: can read Firestore + write to storage bucket
resource "google_project_iam_member" "snapshot_worker_firestore" {
  project = var.project_id
  role    = "roles/datastore.viewer"
  member  = "serviceAccount:${google_service_account.snapshot_worker_sa.email}"
}

resource "google_storage_bucket_iam_member" "snapshot_worker_storage" {
  bucket = google_storage_bucket.snapshots.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.snapshot_worker_sa.email}"
}

# Canvas reader: can read Firestore
resource "google_project_iam_member" "canvas_reader_firestore" {
  project = var.project_id
  role    = "roles/datastore.viewer"
  member  = "serviceAccount:${google_service_account.canvas_reader_sa.email}"
}

# Auth handler: can read/write Firestore (user sessions)
resource "google_project_iam_member" "auth_handler_firestore" {
  project = var.project_id
  role    = "roles/datastore.user"
  member  = "serviceAccount:${google_service_account.auth_handler_sa.email}"
}

# Secret access for relevant functions
resource "google_secret_manager_secret_iam_member" "discord_proxy_secret" {
  secret_id = google_secret_manager_secret.discord_public_key.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.discord_proxy_sa.email}"
}

resource "google_secret_manager_secret_iam_member" "auth_handler_client_secret" {
  secret_id = google_secret_manager_secret.discord_client_secret.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.auth_handler_sa.email}"
}

# ─── Outputs ─────────────────────────────────────────────────────────────────

output "pubsub_topics" {
  value = {
    discord_events  = google_pubsub_topic.discord_events.name
    web_events      = google_pubsub_topic.web_events.name
    pixel_events    = google_pubsub_topic.pixel_events.name
    snapshot_events = google_pubsub_topic.snapshot_events.name
  }
}

output "snapshot_bucket" {
  value = google_storage_bucket.snapshots.name
}
