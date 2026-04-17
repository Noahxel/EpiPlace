terraform {
  required_version = ">= 1.5"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 5.0"
    }
    google-beta = {
      source  = "hashicorp/google-beta"
      version = "~> 5.0"
    }
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.0"
    }
    time = {
      source  = "hashicorp/time"
      version = "~> 0.9"
    }
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

provider "google-beta" {
  project = var.project_id
  region  = var.region
}

# ─── Pub/Sub Topics ──────────────────────────────────────────────────────────

resource "google_pubsub_topic" "discord_events" {
  name = "discord-events"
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
  name                    = "(default)"
  location_id             = var.region
  type                    = "FIRESTORE_NATIVE"
  delete_protection_state = "DELETE_PROTECTION_DISABLED"
  deletion_policy         = "DELETE"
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

# Web proxy: can publish to pixel-events topic
resource "google_pubsub_topic_iam_member" "web_proxy_publish_pixel" {
  topic  = google_pubsub_topic.pixel_events.name
  role   = "roles/pubsub.publisher"
  member = "serviceAccount:${google_service_account.web_proxy_sa.email}"
}

# Web proxy: can read Firestore to validate session tokens
resource "google_project_iam_member" "web_proxy_firestore" {
  project = var.project_id
  role    = "roles/datastore.viewer"
  member  = "serviceAccount:${google_service_account.web_proxy_sa.email}"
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

# ─── Enable Required APIs ────────────────────────────────────────────────────

resource "google_project_service" "cloudfunctions" {
  service            = "cloudfunctions.googleapis.com"
  disable_on_destroy = false
}

resource "google_project_service" "cloudbuild" {
  service            = "cloudbuild.googleapis.com"
  disable_on_destroy = false
}

resource "google_project_service" "run" {
  service            = "run.googleapis.com"
  disable_on_destroy = false
}

resource "google_project_service" "artifactregistry" {
  service            = "artifactregistry.googleapis.com"
  disable_on_destroy = false
}

resource "google_project_service" "eventarc" {
  service            = "eventarc.googleapis.com"
  disable_on_destroy = false
}

resource "google_project_service" "pubsub" {
  service            = "pubsub.googleapis.com"
  disable_on_destroy = false
}

resource "google_project_service" "apigateway" {
  service            = "apigateway.googleapis.com"
  disable_on_destroy = false
}

resource "google_project_service" "servicecontrol" {
  service            = "servicecontrol.googleapis.com"
  disable_on_destroy = false
}

resource "google_project_service" "servicemanagement" {
  service            = "servicemanagement.googleapis.com"
  disable_on_destroy = false
}

# Wait for APIs to fully propagate before deploying functions
resource "time_sleep" "wait_for_apis" {
  create_duration = "60s"
  depends_on = [
    google_project_service.cloudfunctions,
    google_project_service.cloudbuild,
    google_project_service.run,
    google_project_service.artifactregistry,
    google_project_service.eventarc,
    google_project_service.pubsub,
    google_project_service.apigateway,
    google_project_service.servicecontrol,
    google_project_service.servicemanagement,
  ]
}

# ─── Source Archives ─────────────────────────────────────────────────────────

data "archive_file" "discord_proxy" {
  type        = "zip"
  source_dir  = "${path.module}/../functions/discord-proxy"
  output_path = "${path.module}/.build/discord-proxy.zip"
  excludes    = ["node_modules", "dist"]
}

data "archive_file" "web_proxy" {
  type        = "zip"
  source_dir  = "${path.module}/../functions/web-proxy"
  output_path = "${path.module}/.build/web-proxy.zip"
  excludes    = ["node_modules", "dist"]
}

data "archive_file" "pixel_worker" {
  type        = "zip"
  source_dir  = "${path.module}/../functions/pixel-worker"
  output_path = "${path.module}/.build/pixel-worker.zip"
  excludes    = ["node_modules", "dist"]
}

data "archive_file" "discord_worker" {
  type        = "zip"
  source_dir  = "${path.module}/../functions/discord-worker"
  output_path = "${path.module}/.build/discord-worker.zip"
  excludes    = ["node_modules", "dist"]
}

data "archive_file" "snapshot_worker" {
  type        = "zip"
  source_dir  = "${path.module}/../functions/snapshot-worker"
  output_path = "${path.module}/.build/snapshot-worker.zip"
  excludes    = ["node_modules", "dist"]
}

data "archive_file" "canvas_reader" {
  type        = "zip"
  source_dir  = "${path.module}/../functions/canvas-reader"
  output_path = "${path.module}/.build/canvas-reader.zip"
  excludes    = ["node_modules", "dist"]
}

data "archive_file" "auth_handler" {
  type        = "zip"
  source_dir  = "${path.module}/../functions/auth-handler"
  output_path = "${path.module}/.build/auth-handler.zip"
  excludes    = ["node_modules", "dist"]
}

# ─── Upload Source to GCS ────────────────────────────────────────────────────

resource "google_storage_bucket_object" "discord_proxy_source" {
  name   = "discord-proxy-${data.archive_file.discord_proxy.output_md5}.zip"
  bucket = google_storage_bucket.function_source.name
  source = data.archive_file.discord_proxy.output_path
}

resource "google_storage_bucket_object" "web_proxy_source" {
  name   = "web-proxy-${data.archive_file.web_proxy.output_md5}.zip"
  bucket = google_storage_bucket.function_source.name
  source = data.archive_file.web_proxy.output_path
}

resource "google_storage_bucket_object" "pixel_worker_source" {
  name   = "pixel-worker-${data.archive_file.pixel_worker.output_md5}.zip"
  bucket = google_storage_bucket.function_source.name
  source = data.archive_file.pixel_worker.output_path
}

resource "google_storage_bucket_object" "discord_worker_source" {
  name   = "discord-worker-${data.archive_file.discord_worker.output_md5}.zip"
  bucket = google_storage_bucket.function_source.name
  source = data.archive_file.discord_worker.output_path
}

resource "google_storage_bucket_object" "snapshot_worker_source" {
  name   = "snapshot-worker-${data.archive_file.snapshot_worker.output_md5}.zip"
  bucket = google_storage_bucket.function_source.name
  source = data.archive_file.snapshot_worker.output_path
}

resource "google_storage_bucket_object" "canvas_reader_source" {
  name   = "canvas-reader-${data.archive_file.canvas_reader.output_md5}.zip"
  bucket = google_storage_bucket.function_source.name
  source = data.archive_file.canvas_reader.output_path
}

resource "google_storage_bucket_object" "auth_handler_source" {
  name   = "auth-handler-${data.archive_file.auth_handler.output_md5}.zip"
  bucket = google_storage_bucket.function_source.name
  source = data.archive_file.auth_handler.output_path
}

# ─── Service Agent Permissions ───────────────────────────────────────────────

data "google_project" "project" {}

# Pub/Sub service agent needs token creator for Eventarc push
resource "google_project_iam_member" "pubsub_token_creator" {
  project = var.project_id
  role    = "roles/iam.serviceAccountTokenCreator"
  member  = "serviceAccount:service-${data.google_project.project.number}@gcp-sa-pubsub.iam.gserviceaccount.com"
  depends_on = [google_project_service.pubsub, time_sleep.wait_for_apis]
}

# Cloud Functions service agent needs Artifact Registry access
resource "google_project_iam_member" "cf_agent_ar_reader" {
  project = var.project_id
  role    = "roles/artifactregistry.reader"
  member  = "serviceAccount:service-${data.google_project.project.number}@gcf-admin-robot.iam.gserviceaccount.com"
  depends_on = [time_sleep.wait_for_apis]
}

# ─── Cloud Functions (HTTP) ──────────────────────────────────────────────────

resource "google_cloudfunctions2_function" "discord_proxy" {
  name     = "discord-proxy"
  location = var.region

  depends_on = [
    time_sleep.wait_for_apis,
    google_project_iam_member.cf_agent_ar_reader,
  ]

  build_config {
    runtime     = "nodejs20"
    entry_point = "discordProxy"
    source {
      storage_source {
        bucket = google_storage_bucket.function_source.name
        object = google_storage_bucket_object.discord_proxy_source.name
      }
    }
  }

  service_config {
    max_instance_count    = 10
    available_memory      = "256M"
    timeout_seconds       = 60
    service_account_email = google_service_account.discord_proxy_sa.email
    ingress_settings      = "ALLOW_ALL"
    environment_variables = {
      PUBSUB_TOPIC = "discord-events"
    }
    secret_environment_variables {
      key        = "DISCORD_PUBLIC_KEY"
      project_id = var.project_id
      secret     = google_secret_manager_secret.discord_public_key.secret_id
      version    = "latest"
    }
  }
}

resource "google_cloudfunctions2_function" "web_proxy" {
  name     = "web-proxy"
  location = var.region

  depends_on = [
    time_sleep.wait_for_apis,
    google_project_iam_member.cf_agent_ar_reader,
  ]

  build_config {
    runtime     = "nodejs20"
    entry_point = "webProxy"
    source {
      storage_source {
        bucket = google_storage_bucket.function_source.name
        object = google_storage_bucket_object.web_proxy_source.name
      }
    }
  }

  service_config {
    max_instance_count    = 10
    available_memory      = "256M"
    timeout_seconds       = 60
    service_account_email = google_service_account.web_proxy_sa.email
    ingress_settings      = "ALLOW_ALL"
    environment_variables = {
      PUBSUB_TOPIC = "pixel-events"
    }
  }
}

resource "google_cloudfunctions2_function" "canvas_reader" {
  name     = "canvas-reader"
  location = var.region

  depends_on = [
    time_sleep.wait_for_apis,
    google_project_iam_member.cf_agent_ar_reader,
  ]

  build_config {
    runtime     = "nodejs20"
    entry_point = "canvasReader"
    source {
      storage_source {
        bucket = google_storage_bucket.function_source.name
        object = google_storage_bucket_object.canvas_reader_source.name
      }
    }
  }

  service_config {
    max_instance_count    = 10
    available_memory      = "256M"
    timeout_seconds       = 60
    service_account_email = google_service_account.canvas_reader_sa.email
    ingress_settings      = "ALLOW_ALL"
  }
}

resource "google_cloudfunctions2_function" "auth_handler" {
  name     = "auth-handler"
  location = var.region

  depends_on = [
    time_sleep.wait_for_apis,
    google_project_iam_member.cf_agent_ar_reader,
  ]

  build_config {
    runtime     = "nodejs20"
    entry_point = "authHandler"
    source {
      storage_source {
        bucket = google_storage_bucket.function_source.name
        object = google_storage_bucket_object.auth_handler_source.name
      }
    }
  }

  service_config {
    max_instance_count    = 10
    available_memory      = "256M"
    timeout_seconds       = 60
    service_account_email = google_service_account.auth_handler_sa.email
    ingress_settings      = "ALLOW_ALL"
    environment_variables = {
      DISCORD_CLIENT_ID = var.discord_client_id
      FRONTEND_URL      = var.frontend_url
      REDIRECT_URI      = "${trimsuffix(var.frontend_url, "/")}/callback"
    }
    secret_environment_variables {
      key        = "DISCORD_CLIENT_SECRET"
      project_id = var.project_id
      secret     = google_secret_manager_secret.discord_client_secret.secret_id
      version    = "latest"
    }
  }
}

# ─── Cloud Functions (Pub/Sub Triggered) ─────────────────────────────────────

resource "google_cloudfunctions2_function" "discord_worker" {
  name     = "discord-worker"
  location = var.region

  depends_on = [
    time_sleep.wait_for_apis,
    google_project_iam_member.cf_agent_ar_reader,
    google_project_iam_member.pubsub_token_creator,
  ]

  build_config {
    runtime     = "nodejs20"
    entry_point = "discordWorker"
    source {
      storage_source {
        bucket = google_storage_bucket.function_source.name
        object = google_storage_bucket_object.discord_worker_source.name
      }
    }
  }

  service_config {
    max_instance_count    = 10
    available_memory      = "256M"
    timeout_seconds       = 120
    service_account_email = google_service_account.discord_worker_sa.email
    ingress_settings      = "ALLOW_INTERNAL_ONLY"
    environment_variables = {
      PIXEL_TOPIC    = "pixel-events"
      SNAPSHOT_TOPIC = "snapshot-events"
    }
  }

  event_trigger {
    trigger_region = var.region
    event_type     = "google.cloud.pubsub.topic.v1.messagePublished"
    pubsub_topic   = google_pubsub_topic.discord_events.id
    retry_policy   = "RETRY_POLICY_RETRY"
  }
}

resource "google_cloudfunctions2_function" "pixel_worker" {
  name     = "pixel-worker"
  location = var.region

  depends_on = [
    time_sleep.wait_for_apis,
    google_project_iam_member.cf_agent_ar_reader,
    google_project_iam_member.pubsub_token_creator,
  ]

  build_config {
    runtime     = "nodejs20"
    entry_point = "pixelWorker"
    source {
      storage_source {
        bucket = google_storage_bucket.function_source.name
        object = google_storage_bucket_object.pixel_worker_source.name
      }
    }
  }

  service_config {
    max_instance_count    = 10
    available_memory      = "256M"
    timeout_seconds       = 60
    service_account_email = google_service_account.pixel_worker_sa.email
    ingress_settings      = "ALLOW_INTERNAL_ONLY"
  }

  event_trigger {
    trigger_region = var.region
    event_type     = "google.cloud.pubsub.topic.v1.messagePublished"
    pubsub_topic   = google_pubsub_topic.pixel_events.id
    retry_policy   = "RETRY_POLICY_RETRY"
  }
}

resource "google_cloudfunctions2_function" "snapshot_worker" {
  name     = "snapshot-worker"
  location = var.region

  depends_on = [
    time_sleep.wait_for_apis,
    google_project_iam_member.cf_agent_ar_reader,
    google_project_iam_member.pubsub_token_creator,
  ]

  build_config {
    runtime     = "nodejs20"
    entry_point = "snapshotWorker"
    source {
      storage_source {
        bucket = google_storage_bucket.function_source.name
        object = google_storage_bucket_object.snapshot_worker_source.name
      }
    }
  }

  service_config {
    max_instance_count    = 5
    available_memory      = "512M"
    timeout_seconds       = 300
    service_account_email = google_service_account.snapshot_worker_sa.email
    ingress_settings      = "ALLOW_INTERNAL_ONLY"
    environment_variables = {
      SNAPSHOT_BUCKET = google_storage_bucket.snapshots.name
    }
  }

  event_trigger {
    trigger_region = var.region
    event_type     = "google.cloud.pubsub.topic.v1.messagePublished"
    pubsub_topic   = google_pubsub_topic.snapshot_events.id
    retry_policy   = "RETRY_POLICY_RETRY"
  }
}

# ─── API Gateway ─────────────────────────────────────────────────────────────

# Dedicated service account for API Gateway to invoke Cloud Run backends
resource "google_service_account" "api_gateway_sa" {
  account_id   = "api-gateway-sa"
  display_name = "API Gateway Service Account"
}

# Grant Gateway SA permission to invoke each HTTP Cloud Function
resource "google_cloud_run_v2_service_iam_member" "gw_invoke_discord_proxy" {
  name     = google_cloudfunctions2_function.discord_proxy.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.api_gateway_sa.email}"
}

resource "google_cloud_run_v2_service_iam_member" "gw_invoke_web_proxy" {
  name     = google_cloudfunctions2_function.web_proxy.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.api_gateway_sa.email}"
}

resource "google_cloud_run_v2_service_iam_member" "gw_invoke_canvas_reader" {
  name     = google_cloudfunctions2_function.canvas_reader.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.api_gateway_sa.email}"
}

resource "google_cloud_run_v2_service_iam_member" "gw_invoke_auth_handler" {
  name     = google_cloudfunctions2_function.auth_handler.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.api_gateway_sa.email}"
}

# Render the OpenAPI spec with actual function URLs
locals {
  openapi_spec = templatefile("${path.module}/openapi.yaml.tpl", {
    discord_proxy_url = google_cloudfunctions2_function.discord_proxy.service_config[0].uri
    web_proxy_url     = google_cloudfunctions2_function.web_proxy.service_config[0].uri
    canvas_reader_url = google_cloudfunctions2_function.canvas_reader.service_config[0].uri
    auth_handler_url  = google_cloudfunctions2_function.auth_handler.service_config[0].uri
  })
}

# API definition
resource "google_api_gateway_api" "epiplace" {
  provider = google-beta
  api_id   = "epiplace-api"

  depends_on = [time_sleep.wait_for_apis]
}

# API config (OpenAPI spec + service account)
resource "google_api_gateway_api_config" "epiplace" {
  provider      = google-beta
  api           = google_api_gateway_api.epiplace.api_id
  api_config_id = "epiplace-config-${substr(md5(local.openapi_spec), 0, 8)}"

  openapi_documents {
    document {
      path     = "openapi.yaml"
      contents = base64encode(local.openapi_spec)
    }
  }

  gateway_config {
    backend_config {
      google_service_account = google_service_account.api_gateway_sa.email
    }
  }

  lifecycle {
    create_before_destroy = true
  }
}

# API Gateway instance
resource "google_api_gateway_gateway" "epiplace" {
  provider   = google-beta
  gateway_id = "epiplace-gateway"
  region     = var.region
  api_config = google_api_gateway_api_config.epiplace.id

  depends_on = [
    google_cloud_run_v2_service_iam_member.gw_invoke_discord_proxy,
    google_cloud_run_v2_service_iam_member.gw_invoke_web_proxy,
    google_cloud_run_v2_service_iam_member.gw_invoke_canvas_reader,
    google_cloud_run_v2_service_iam_member.gw_invoke_auth_handler,
  ]
}

# ─── Outputs ─────────────────────────────────────────────────────────────────

output "pubsub_topics" {
  value = {
    discord_events  = google_pubsub_topic.discord_events.name
    pixel_events    = google_pubsub_topic.pixel_events.name
    snapshot_events = google_pubsub_topic.snapshot_events.name
  }
}

output "snapshot_bucket" {
  value = google_storage_bucket.snapshots.name
}

output "api_gateway_url" {
  description = "Public API Gateway URL — use this for all frontend/Discord requests"
  value       = "https://${google_api_gateway_gateway.epiplace.default_hostname}"
}

output "function_urls" {
  description = "Internal Cloud Function URLs (not publicly accessible)"
  value = {
    discord_proxy = google_cloudfunctions2_function.discord_proxy.service_config[0].uri
    web_proxy     = google_cloudfunctions2_function.web_proxy.service_config[0].uri
    canvas_reader = google_cloudfunctions2_function.canvas_reader.service_config[0].uri
    auth_handler  = google_cloudfunctions2_function.auth_handler.service_config[0].uri
  }
}

# ─── Enable Monitoring & Trace APIs ──────────────────────────────────────────

resource "google_project_service" "monitoring" {
  service            = "monitoring.googleapis.com"
  disable_on_destroy = false
}

resource "google_project_service" "cloudtrace" {
  service            = "cloudtrace.googleapis.com"
  disable_on_destroy = false
}

# ─── Cloud Trace IAM (HTTP functions emit traces automatically) ───────────────

resource "google_project_iam_member" "discord_proxy_trace" {
  project = var.project_id
  role    = "roles/cloudtrace.agent"
  member  = "serviceAccount:${google_service_account.discord_proxy_sa.email}"
}

resource "google_project_iam_member" "web_proxy_trace" {
  project = var.project_id
  role    = "roles/cloudtrace.agent"
  member  = "serviceAccount:${google_service_account.web_proxy_sa.email}"
}

resource "google_project_iam_member" "canvas_reader_trace" {
  project = var.project_id
  role    = "roles/cloudtrace.agent"
  member  = "serviceAccount:${google_service_account.canvas_reader_sa.email}"
}

resource "google_project_iam_member" "auth_handler_trace" {
  project = var.project_id
  role    = "roles/cloudtrace.agent"
  member  = "serviceAccount:${google_service_account.auth_handler_sa.email}"
}

# ─── Monitoring Notification Channel ────────────────────────────────────────

resource "google_monitoring_notification_channel" "email" {
  count        = var.alert_email != "" ? 1 : 0
  display_name = "EpiPlace Alerts"
  type         = "email"
  labels = {
    email_address = var.alert_email
  }
  depends_on = [google_project_service.monitoring]
}

# ─── Alert Policies ──────────────────────────────────────────────────────────

resource "google_monitoring_alert_policy" "function_5xx_errors" {
  display_name = "EpiPlace: Function 5xx Error Rate"
  combiner     = "OR"

  conditions {
    display_name = "Cloud Run 5xx responses > 5/min"
    condition_threshold {
      filter          = "resource.type = \"cloud_run_revision\" AND metric.type = \"run.googleapis.com/request_count\" AND metric.labels.response_code_class = \"5xx\""
      duration        = "60s"
      comparison      = "COMPARISON_GT"
      threshold_value = 5
      aggregations {
        alignment_period     = "60s"
        per_series_aligner   = "ALIGN_RATE"
        cross_series_reducer = "REDUCE_SUM"
        group_by_fields      = ["resource.label.service_name"]
      }
    }
  }

  notification_channels = var.alert_email != "" ? [google_monitoring_notification_channel.email[0].id] : []
  depends_on            = [google_project_service.monitoring]
}

resource "google_monitoring_alert_policy" "pubsub_message_age" {
  display_name = "EpiPlace: Pub/Sub Processing Delay"
  combiner     = "OR"

  conditions {
    display_name = "Oldest unacked Pub/Sub message > 30s"
    condition_threshold {
      filter          = "resource.type = \"pubsub_subscription\" AND metric.type = \"pubsub.googleapis.com/subscription/oldest_unacked_message_age\""
      duration        = "60s"
      comparison      = "COMPARISON_GT"
      threshold_value = 30
      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_MAX"
      }
    }
  }

  notification_channels = var.alert_email != "" ? [google_monitoring_notification_channel.email[0].id] : []
  depends_on            = [google_project_service.monitoring]
}

# ─── Monitoring Dashboard ────────────────────────────────────────────────────

resource "google_monitoring_dashboard" "epiplace" {
  dashboard_json = jsonencode({
    displayName = "EpiPlace Overview"
    mosaicLayout = {
      columns = 12
      tiles = [
        {
          xPos   = 0
          yPos   = 0
          width  = 6
          height = 4
          widget = {
            title = "Request Rate by Function"
            xyChart = {
              dataSets = [{
                timeSeriesQuery = {
                  timeSeriesFilter = {
                    filter = "resource.type=\"cloud_run_revision\" metric.type=\"run.googleapis.com/request_count\""
                    aggregation = {
                      alignmentPeriod    = "60s"
                      perSeriesAligner   = "ALIGN_RATE"
                      crossSeriesReducer = "REDUCE_SUM"
                      groupByFields      = ["resource.label.service_name"]
                    }
                  }
                }
                plotType           = "LINE"
                minAlignmentPeriod = "60s"
              }]
              yAxis = { label = "req/s", scale = "LINEAR" }
            }
          }
        },
        {
          xPos   = 6
          yPos   = 0
          width  = 6
          height = 4
          widget = {
            title = "5xx Error Rate by Function"
            xyChart = {
              dataSets = [{
                timeSeriesQuery = {
                  timeSeriesFilter = {
                    filter = "resource.type=\"cloud_run_revision\" metric.type=\"run.googleapis.com/request_count\" metric.labels.response_code_class=\"5xx\""
                    aggregation = {
                      alignmentPeriod    = "60s"
                      perSeriesAligner   = "ALIGN_RATE"
                      crossSeriesReducer = "REDUCE_SUM"
                      groupByFields      = ["resource.label.service_name"]
                    }
                  }
                }
                plotType           = "LINE"
                minAlignmentPeriod = "60s"
              }]
              yAxis = { label = "errors/s", scale = "LINEAR" }
            }
          }
        },
        {
          xPos   = 0
          yPos   = 4
          width  = 6
          height = 4
          widget = {
            title = "Request Latency p99 (ms)"
            xyChart = {
              dataSets = [{
                timeSeriesQuery = {
                  timeSeriesFilter = {
                    filter = "resource.type=\"cloud_run_revision\" metric.type=\"run.googleapis.com/request_latencies\""
                    aggregation = {
                      alignmentPeriod    = "60s"
                      perSeriesAligner   = "ALIGN_PERCENTILE_99"
                      crossSeriesReducer = "REDUCE_MEAN"
                      groupByFields      = ["resource.label.service_name"]
                    }
                  }
                }
                plotType           = "LINE"
                minAlignmentPeriod = "60s"
              }]
              yAxis = { label = "ms", scale = "LINEAR" }
            }
          }
        },
        {
          xPos   = 6
          yPos   = 4
          width  = 6
          height = 4
          widget = {
            title = "Pub/Sub Undelivered Messages"
            xyChart = {
              dataSets = [{
                timeSeriesQuery = {
                  timeSeriesFilter = {
                    filter = "resource.type=\"pubsub_subscription\" metric.type=\"pubsub.googleapis.com/subscription/num_undelivered_messages\""
                    aggregation = {
                      alignmentPeriod    = "60s"
                      perSeriesAligner   = "ALIGN_MEAN"
                      crossSeriesReducer = "REDUCE_SUM"
                      groupByFields      = ["resource.label.subscription_id"]
                    }
                  }
                }
                plotType           = "LINE"
                minAlignmentPeriod = "60s"
              }]
              yAxis = { label = "messages", scale = "LINEAR" }
            }
          }
        }
      ]
    }
  })
  depends_on = [google_project_service.monitoring]
}
