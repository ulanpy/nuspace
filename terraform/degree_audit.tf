# Async degree-audit: Cloud Tasks queue + Cloud Run worker + private GCS handoff.

locals {
  degree_audit_bucket_name = var.degree_audit_bucket_name != "" ? var.degree_audit_bucket_name : "${var.project_id}-degree-audit-tmp"
  degree_audit_bucket      = google_storage_bucket.degree_audit_tmp.name
}

resource "google_service_account" "degree_audit_worker" {
  depends_on   = [google_project_service.iam_api]
  project      = var.project_id
  account_id   = var.degree_audit_worker_account_id
  display_name = "Nuspace Degree Audit Worker"
  description  = "Runtime identity for the async degree-audit Cloud Run worker (GCS temp bucket only)"
}

resource "google_service_account" "degree_audit_task" {
  depends_on   = [google_project_service.iam_api]
  project      = var.project_id
  account_id   = var.degree_audit_task_account_id
  display_name = "Nuspace Degree Audit Task Invoker"
  description  = "OIDC identity used by Cloud Tasks to invoke the degree-audit worker"
}

resource "google_storage_bucket" "degree_audit_tmp" {
  depends_on = [google_project_service.storage_api]

  project                     = var.project_id
  name                        = local.degree_audit_bucket_name
  location                    = var.region
  storage_class               = "STANDARD"
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false

  soft_delete_policy {
    retention_duration_seconds = 0
  }

  lifecycle_rule {
    condition {
      age = 1
    }
    action {
      type = "Delete"
    }
  }
}

resource "google_storage_bucket_iam_member" "degree_audit_worker_object_admin" {
  bucket = google_storage_bucket.degree_audit_tmp.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.degree_audit_worker.email}"
}

resource "google_cloud_tasks_queue" "degree_audit" {
  depends_on = [google_project_service.cloudtasks_api]
  project    = var.project_id
  location   = var.region
  name       = var.degree_audit_queue_name

  rate_limits {
    max_dispatches_per_second = 2
    max_concurrent_dispatches = 10
  }

  retry_config {
    max_attempts  = 4
    min_backoff   = "10s"
    max_backoff   = "300s"
    max_doublings = 2
  }
}

resource "google_cloud_tasks_queue_iam_member" "degree_audit_enqueuer" {
  project  = var.project_id
  location = google_cloud_tasks_queue.degree_audit.location
  name     = google_cloud_tasks_queue.degree_audit.name
  role     = "roles/cloudtasks.enqueuer"
  member   = "serviceAccount:${google_service_account.vm_service_account.email}"
}

resource "google_service_account_iam_member" "vm_act_as_degree_audit_task" {
  service_account_id = google_service_account.degree_audit_task.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.vm_service_account.email}"
}

resource "google_service_account_iam_member" "cloud_tasks_service_agent_token_creator" {
  service_account_id = google_service_account.degree_audit_task.name
  role               = "roles/iam.serviceAccountTokenCreator"
  member             = "serviceAccount:service-${data.google_project.current.number}@gcp-sa-cloudtasks.iam.gserviceaccount.com"
}

resource "google_cloud_run_v2_service" "degree_audit_worker" {
  depends_on = [google_project_service.run_api]

  project  = var.project_id
  location = var.region
  name     = var.degree_audit_worker_service_name
  ingress  = "INGRESS_TRAFFIC_ALL"

  template {
    service_account                  = google_service_account.degree_audit_worker.email
    timeout                          = "300s"
    max_instance_request_concurrency = 1

    scaling {
      min_instance_count = 0
      max_instance_count = 10
    }

    containers {
      image   = var.degree_audit_worker_image
      command = ["/nuros/backend/.venv/bin/uvicorn"]
      args = [
        "backend.modules.courses.degree_audit.worker:app",
        "--host",
        "0.0.0.0",
        "--port",
        "8080",
      ]

      env {
        name  = "PYTHONPATH"
        value = "/nuros"
      }
      env {
        name  = "PYTHONUNBUFFERED"
        value = "1"
      }
      env {
        name  = "GCP_PROJECT_ID"
        value = var.project_id
      }
      env {
        name  = "DEGREE_AUDIT_BUCKET_NAME"
        value = local.degree_audit_bucket
      }
      env {
        name  = "DEGREE_AUDIT_API_BASE_URL"
        value = var.degree_audit_api_base_url
      }
      env {
        name  = "DEGREE_AUDIT_CALLBACK_AUDIENCE"
        value = var.degree_audit_api_base_url
      }

      resources {
        limits = {
          cpu    = "1"
          memory = "1Gi"
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [
      template[0].containers[0].image,
      scaling,
    ]
  }
}

resource "google_cloud_run_v2_service_iam_member" "degree_audit_worker_invoker" {
  project  = var.project_id
  location = google_cloud_run_v2_service.degree_audit_worker.location
  name     = google_cloud_run_v2_service.degree_audit_worker.name
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.degree_audit_task.email}"
}

# The deploy workflow runs as the Ansible service account and updates the worker
# image after each release.
resource "google_cloud_run_v2_service_iam_member" "degree_audit_worker_ansible_developer" {
  project  = var.project_id
  location = google_cloud_run_v2_service.degree_audit_worker.location
  name     = google_cloud_run_v2_service.degree_audit_worker.name
  role     = "roles/run.developer"
  member   = "serviceAccount:${google_service_account.ansible_service_account.email}"
}

resource "google_service_account_iam_member" "ansible_act_as_degree_audit_worker" {
  service_account_id = google_service_account.degree_audit_worker.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.ansible_service_account.email}"
}
