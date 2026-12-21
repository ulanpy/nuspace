# outputs.tf

# An output block makes it easy to find the IP address after Terraform applies the changes.
output "vm_public_ip" {
  value = google_compute_address.static_ip.address
}

# Convenient outputs for the newly created bucket
output "media_bucket_name" {
  value = google_storage_bucket.media_bucket_target.name
}

output "media_bucket_url" {
  value = format("gs://%s", google_storage_bucket.media_bucket_target.name)
}

# Service account information
output "vm_service_account_email" {
  value       = google_service_account.vm_service_account.email
  description = "Email of the service account attached to the VM"
}

output "backups_bucket_name" {
  value       = google_storage_bucket.backups.name
  description = "GCS bucket for WAL-G and pg_dump backups"
}

output "backups_bucket_url" {
  value       = format("gs://%s", google_storage_bucket.backups.name)
  description = "GCS URL for backups (wal-g/ and pg-dump/ prefixes)"
}

# Ansible service account information
output "ansible_service_account_email" {
  value       = google_service_account.ansible_service_account.email
  description = "Email of the Ansible service account"
}

output "signing_service_account_email" {
  value       = google_service_account.signing_service_account.email
  description = "Email of the signing service account"
}

output "signing_service_account_key_json" {
  value = jsonencode({
    type                        = "service_account"
    project_id                  = var.project_id
    private_key_id              = reverse(split("/", google_service_account_key.signing_service_account_key.name))[0]
    private_key                 = replace(base64decode(google_service_account_key.signing_service_account_key.private_key), "\n", "\\n")
    client_email                = google_service_account.signing_service_account.email
    client_id                   = google_service_account.signing_service_account.unique_id
    auth_uri                    = "https://accounts.google.com/o/oauth2/auth"
    token_uri                   = "https://oauth2.googleapis.com/token"
    auth_provider_x509_cert_url = "https://www.googleapis.com/oauth2/v1/certs"
    client_x509_cert_url        = "https://www.googleapis.com/robot/v1/metadata/x509/${google_service_account.signing_service_account.email}"
    universe_domain             = "googleapis.com"
  })
  sensitive   = true
  description = "Service account key JSON for signing service account"
}

output "project_number" {
  value       = data.google_project.current.number
  description = "Project number"
}

# WIF pool and provider resource names
output "wif_pool_name" {
  value       = google_iam_workload_identity_pool.github_pool.name
  description = "Full resource name of the WIF pool"
}

output "wif_provider_name" {
  value       = google_iam_workload_identity_pool_provider.github_provider.name
  description = "Full resource name of the WIF provider"
}

output "schedule_sync_job_name" {
  value       = google_cloud_run_v2_job.schedule_sync.name
  description = "Cloud Run Job that parses registrar PDFs into GCS"
}

output "schedule_sync_job_uri" {
  value = format(
    "projects/%s/locations/%s/jobs/%s",
    var.project_id,
    var.region,
    google_cloud_run_v2_job.schedule_sync.name,
  )
  description = "Full resource name of the schedule sync Cloud Run Job"
}

output "schedule_sync_gcs_object" {
  value       = format("gs://%s/registrar/course_schedule_catalog.json", var.media_bucket_name)
  description = "GCS object written by the schedule sync job and read by FastAPI"
}

output "channel_poll_job_name" {
  value       = google_cloud_run_v2_job.channel_poll.name
  description = "Cloud Run Job that polls Telegram channel previews into GCS"
}

output "channel_poll_gcs_prefix" {
  value       = format("gs://%s/telegram/", var.media_bucket_name)
  description = "GCS prefix the channel poll job writes (telegram/<channel>/result.json) and FastAPI indexes"
}

output "degree_audit_bucket_name" {
  value       = google_storage_bucket.degree_audit_tmp.name
  description = "Private GCS bucket for async degree-audit job bundles"
}

output "degree_audit_queue_name" {
  value       = google_cloud_tasks_queue.degree_audit.name
  description = "Cloud Tasks queue for async degree-audit jobs"
}

output "degree_audit_worker_url" {
  value       = google_cloud_run_v2_service.degree_audit_worker.uri
  description = "Cloud Run URL of the degree-audit worker"
}

output "degree_audit_worker_service_account" {
  value       = google_service_account.degree_audit_worker.email
  description = "Runtime service account of the degree-audit worker"
}

output "degree_audit_task_service_account" {
  value       = google_service_account.degree_audit_task.email
  description = "OIDC service account used by Cloud Tasks to invoke the degree-audit worker"
}
