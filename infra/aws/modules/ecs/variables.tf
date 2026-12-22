variable "project_name" {
  type        = string
  description = "Project name"
}

variable "environment" {
  type        = string
  description = "Environment name"
}

variable "private_subnet_ids" {
  type        = list(string)
  description = "Private subnet IDs for ECS Fargate task placement"
}

variable "app_security_group_id" {
  type        = string
  description = "Security group ID for app container"
}

variable "postgres_security_group_id" {
  type        = string
  description = "Security group ID for postgres container"
}

variable "kms_key_arn" {
  type        = string
  description = "KMS Key ARN for CloudWatch log group encryption"
}

variable "efs_file_system_id" {
  type        = string
  description = "EFS File System ID"
}

variable "efs_access_point_id" {
  type        = string
  description = "EFS Access Point ID for PostgreSQL"
}

variable "app_secrets_arn" {
  type        = string
  description = "ARN of Secrets Manager application secret container"
}

variable "db_secrets_arn" {
  type        = string
  description = "ARN of Secrets Manager database secret container"
}

variable "runtime_enabled" {
  type        = bool
  description = "Include runtime resources only in a separately approved rollout"
}

variable "vpc_id" { type = string }

variable "efs_file_system_arn" { type = string }

variable "efs_access_point_arn" { type = string }

variable "repository_arn" { type = string }

variable "repository_url" { type = string }

variable "app_release" {
  type = object({
    digest = string
  })
  validation {
    condition = var.app_release == null ? true : (
      can(regex("^sha256:[0-9a-f]{64}$", var.app_release.digest))
    )
    error_message = "An immutable demo application digest is required."
  }
}

variable "database_ready" {
  type        = bool
  description = "Enable only after a reviewed database release and transport preflight"
}

variable "demo_subnet_ids" {
  type        = list(string)
  description = "Dedicated outbound-only subnets for the demo"
}

variable "demo_db_secret_arn" {
  type        = string
  description = "Isolated demo database bootstrap credential reference"
}
