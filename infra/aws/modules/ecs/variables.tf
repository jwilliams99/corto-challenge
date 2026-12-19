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

variable "target_group_arn" {
  type        = string
  description = "ALB target group ARN for app container"
}

variable "ecs_execution_role_arn" {
  type        = string
  description = "ECS Task Execution Role ARN"
}

variable "ecs_task_role_arn" {
  type        = string
  description = "ECS Task Role ARN"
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

variable "app_image" {
  type        = string
  default     = "node:24-alpine"
  description = "Docker image for Encore unified container"
}

variable "app_secrets_arn" {
  type        = string
  description = "ARN of Secrets Manager application secret container"
}

variable "db_secrets_arn" {
  type        = string
  description = "ARN of Secrets Manager database secret container"
}
