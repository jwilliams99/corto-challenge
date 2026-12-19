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
  description = "KMS Key ARN for Secrets Manager encryption at rest"
}

variable "ecs_execution_role_name" {
  type        = string
  description = "ECS Execution Role name to attach Secrets Manager decryption policy to"
}
