# Staging environment variables
credentials_file = "./creds/staging.json"

# Boot disk strategy
use_existing_boot_disk = false
use_boot_snapshot      = false
boot_snapshot_name     = null
boot_disk_size_gb      = 30
boot_disk_type         = "pd-standard"


project_id = "nuspace-staging"
region     = "europe-central2"
zone       = "europe-central2-a"

cloud_run_image_repository = "nuspace-staging-images"
channel_poll_job_image     = "europe-central2-docker.pkg.dev/nuspace-staging/nuspace-staging-images/fastapi@sha256:f7dc2548a219b864c382d35eadeee2148f681f41564692b6b42e1a8e1964c24c"

vm_name          = "nuspace-instance"
vm_machine_type  = "e2-medium"
vm_instance_tags = ["https-server"]
static_ip_name   = "nuspace-static-ip"

media_bucket_name = "nuspace-media-staging"
logs_bucket_name  = "nuspace-logs-staging"

backups_bucket_name = "nuspace-backups-staging"

# Pub/Sub
topic_name          = "gcs-object-created"
subscription_name   = "gcs-object-created-sub"
subscription_suffix = "staging"

# Run 15 minutes after the production sync to spread registrar requests.
schedule_sync_cron = "30 * * * *"

push_endpoint                   = "https://stage.nuspace.kz/api/bucket/gcs-hook"
push_auth_service_account_email = "nuspace-vm-sa@nuspace-staging.iam.gserviceaccount.com"
push_auth_audience              = "nuspace"

# Service accounts (IDs)
vm_account_id      = "nuspace-vm-sa"
ansible_account_id = "nuspace-ansible-sa"
signing_account_id = "nuspace-signing-sa"


media_migration_region = "europe-central2"

# WIF: GitHub repo allowed to impersonate (format: owner/repo)
github_repository = "ulanpy/nuspace"

degree_audit_worker_image = "europe-central2-docker.pkg.dev/nuspace-staging/nuspace-staging-images/fastapi@sha256:f7dc2548a219b864c382d35eadeee2148f681f41564692b6b42e1a8e1964c24c"

degree_audit_api_base_url = "https://stage.nuspace.kz"
