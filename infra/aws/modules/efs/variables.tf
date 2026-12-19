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
  description = "List of private subnet IDs for EFS mount targets"
}

variable "efs_security_group_id" {
  type        = string
  description = "Security group ID for EFS mount targets"
}

variable "kms_key_arn" {
  type        = string
  description = "KMS Key ARN for EFS encryption at rest"
}
