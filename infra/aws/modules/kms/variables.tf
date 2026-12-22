variable "project_name" {
  type        = string
  description = "Project name"
}

variable "environment" {
  type        = string
  description = "Environment name"
}

variable "runtime_enabled" {
  type        = bool
  description = "Include runtime resources only in a separately approved rollout"
}
