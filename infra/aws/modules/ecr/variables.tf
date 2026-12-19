variable "project_name" {
  type        = string
  description = "Project name"
}

variable "environment" {
  type        = string
  description = "Environment name"
}

variable "kms_key_arn" {
  type        = string
  description = "KMS Key ARN for ECR image encryption at rest"
}
