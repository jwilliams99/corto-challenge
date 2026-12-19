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
  default     = ""
  description = "Optional ARN of the ALB to associate WAF with"
}
