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
  description = "ID of the VPC"
}

variable "app_port" {
  type        = number
  default     = 3000
  description = "Port the application listens on"
}
