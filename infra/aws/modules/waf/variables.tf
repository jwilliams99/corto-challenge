variable "project_name" {
  type        = string
  description = "Project name"
}

variable "environment" {
  type        = string
  description = "Environment name"
}

variable "alb_arn" {
  type        = string
  description = "ARN of the Application Load Balancer"
}
