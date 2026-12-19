variable "project_name" {
  type        = string
  description = "Project name"
}

variable "environment" {
  type        = string
  description = "Environment name"
}

variable "vpc_id" {
  type        = string
  description = "VPC ID"
}

variable "kms_key_arn" {
  type        = string
  description = "KMS Key ARN for CloudWatch log group encryption"
}
