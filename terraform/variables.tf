

variable "push_endpoint" {
  description = "Full HTTPS endpoint for Pub/Sub push (e.g., https://nuspace.kz/api/bucket/gcs-hook)"
  type        = string
}

variable "push_auth_service_account_email" {
  description = "Service account email to sign OIDC tokens for Pub/Sub push (defaults to VM SA)"
  type        = string
  default     = ""
}

variable "push_auth_audience" {
  description = "OIDC audience value expected by the receiver"
  type        = string
}

variable "subscription_suffix" {
  description = "Suffix to distinguish subscription names across environments"
  type        = string
}

variable "project_id" {
  description = "Project ID"
  type        = string
}

variable "region" {
  description = "Region"
  type        = string
}

variable "cloud_run_image_repository" {
  description = "Existing regional Artifact Registry repository where GitHub Actions publishes Cloud Run images"
  type        = string
  default     = null
}

variable "network_name" {
  description = "VPC network name"
  type        = string
  default     = "nuspace-vpc"
}

variable "subnetwork_name" {
  description = "Subnetwork name"
  type        = string
  default     = "nuspace-subnet"
}

variable "subnetwork_cidr" {
  description = "CIDR for the subnetwork"
  type        = string
  default     = "10.13.0.0/20"
}

variable "wireguard_subnet_cidr" {
  description = "CIDR for WireGuard clients"
  type        = string
  default     = "10.13.13.0/24"
}

variable "zone" {
  description = "Zone"
  type        = string
}

variable "credentials_file" {
  description = "Path to Google Cloud credentials JSON file"
  type        = string
}

variable "vm_name" {
  description = "VM name"
  type        = string
}

variable "vm_machine_type" {
  description = "VM machine type"
  type        = string
}

variable "vm_instance_tags" {
  description = "Instance tags"
  type        = list(string)
}

variable "static_ip_name" {
  description = "Static IP name"
  type        = string
}

variable "media_bucket_name" {
  description = "Media bucket name. nuspace-media-staging/nuspace-media-production"
  type        = string
}

variable "logs_bucket_name" {
  description = "Logs bucket name. nuspace-logs-staging/nuspace-logs-production"
  type        = string
}

variable "backups_bucket_name" {
  description = "GCS bucket for WAL-G (prefix wal-g/) and pg_dump (prefix pg-dump/) backups"
  type        = string
}

variable "backup_bucket_region" {
  description = "Region for backup buckets (co-locate with VM when possible)"
  type        = string
  default     = null
}



variable "media_migration_region" {
  description = "Region for the target media bucket during migration"
  type        = string
}

variable "vm_account_id" {
  description = "VM account ID"
  type        = string
}

variable "ansible_account_id" {
  description = "Ansible account ID"
  type        = string
}

variable "signing_account_id" {
  description = "Service account ID for signing GCS URLs"
  type        = string
}

variable "topic_name" {
  description = "Topic name"
  type        = string
}

variable "subscription_name" {
  description = "Subscription name prefix (suffix from subscription_suffix)"
  type        = string
}

# Boot disk strategy
variable "use_existing_boot_disk" {
  description = "Use an existing boot disk instead of creating one"
  type        = bool
  default     = false
}

variable "existing_boot_disk_name" {
  description = "Name of the existing boot disk to attach (when use_existing_boot_disk = true)"
  type        = string
  default     = null
}

variable "boot_disk_size_gb" {
  description = "Size of boot disk when creating a new one"
  type        = number
}

variable "boot_disk_type" {
  description = "Type of boot disk when creating a new one"
  type        = string
  default     = "pd-standard"
}

# Snapshot-based boot restoration/migration
variable "use_boot_snapshot" {
  description = "Create boot disk from a snapshot when true (ignores image)"
  type        = bool
  default     = false
}

variable "boot_snapshot_name" {
  description = "Snapshot name to restore from when use_boot_snapshot = true"
  type        = string
  default     = null
}

# GitHub OIDC settings for WIF
variable "github_repository" {
  description = "GitHub repository in the form owner/repo that is allowed to impersonate via WIF"
  type        = string
}

variable "github_branches" {
  description = "List of Git refs (branch names) allowed to impersonate (e.g., ['main','dev'])"
  type        = list(string)
  default     = ["main", "dev"]
}

variable "schedule_sync_job_name" {
  description = "Cloud Run Job name for registrar schedule PDF → GCS sync"
  type        = string
  default     = "schedule-sync-job"
}

variable "schedule_sync_job_image" {
  description = "Container image for the schedule sync Cloud Run Job (same as fastapi)"
  type        = string
  default     = "kamikadze24/fastapi:latest"
}

variable "schedule_sync_job_account_id" {
  description = "Service account ID for the schedule sync Cloud Run Job"
  type        = string
  default     = "nuspace-schedule-sync-job"
}

variable "schedule_sync_scheduler_account_id" {
  description = "Service account ID for Cloud Scheduler invoking the schedule sync job"
  type        = string
  default     = "nuspace-schedule-sync-sched"
}

variable "schedule_sync_cron" {
  description = "Cron schedule (UTC) for registrar schedule sync job (hourly during registration; switch back to daily after)"
  type        = string
  default     = "0 5 * * *"
}

variable "channel_poll_job_name" {
  description = "Cloud Run Job name for the daily Telegram channel poll to GCS"
  type        = string
  default     = "channel-poll-job"
}

variable "channel_poll_job_image" {
  description = "Container image for the channel poll Cloud Run Job (same as fastapi)"
  type        = string
  default     = "kamikadze24/fastapi:latest"
}

variable "channel_poll_job_account_id" {
  description = "Service account ID for the channel poll Cloud Run Job"
  type        = string
  default     = "nuspace-channel-poll-job"
}

variable "channel_poll_scheduler_account_id" {
  description = "Service account ID for Cloud Scheduler invoking the channel poll job"
  type        = string
  default     = "nuspace-channel-poll-sched"
}

variable "channel_poll_cron" {
  description = "Cron schedule (UTC) for the Telegram channel poll job"
  type        = string
  default     = "30 5 * * *"
}

variable "telegram_poll_channels" {
  description = "Comma-separated public Telegram channel usernames (no @) the poll job follows"
  type        = string
  default     = ""
}

variable "telegram_alert_bot_token" {
  description = "Telegram bot token the poll job alerts with on a parse failure"
  type        = string
  sensitive   = true
  default     = ""
}

variable "telegram_alert_chat_id" {
  description = "Telegram chat ID the poll job alerts"
  type        = string
  default     = ""
}

variable "degree_audit_bucket_name" {
  description = "Private temp bucket for async degree-audit input/result bundles (defaults to <project>-degree-audit-tmp)"
  type        = string
  default     = ""
}

variable "degree_audit_queue_name" {
  description = "Cloud Tasks queue for async degree-audit jobs"
  type        = string
  default     = "degree-audit"
}

variable "degree_audit_worker_service_name" {
  description = "Cloud Run service name for the degree-audit worker"
  type        = string
  default     = "degree-audit-worker"
}

variable "degree_audit_worker_image" {
  description = "Container image for the degree-audit worker service (same backend image as fastapi)"
  type        = string
  default     = "kamikadze24/fastapi:latest"
}

variable "degree_audit_worker_account_id" {
  description = "Service account ID for the degree-audit worker runtime"
  type        = string
  default     = "nuspace-degree-audit-worker"
}

variable "degree_audit_task_account_id" {
  description = "Service account ID used by Cloud Tasks OIDC tokens to invoke the degree-audit worker"
  type        = string
  default     = "nuspace-degree-audit-invoker"
}

variable "degree_audit_api_base_url" {
  description = "Public API base URL the worker uses for completion callbacks"
  type        = string
  default     = "https://nuspace.kz"
}
