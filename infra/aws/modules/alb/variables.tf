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

variable "public_subnet_ids" {
  type        = list(string)
  description = "Public subnet IDs for ALB placement"
}

variable "alb_security_group_id" {
  type        = string
  description = "Security group ID for the ALB"
}

variable "origin_secret_header" {
  type        = string
  default     = ""
  sensitive   = true
  description = "Expected value of X-Encore-Origin-Secret header from Cloudflare"
}

variable "https_enabled" {
  type        = bool
  description = "Plan listener topology independently of the pending ACM certificate ARN"
}

variable "certificate_arn" {
  type        = string
  default     = ""
  description = "ACM Certificate ARN for HTTPS listener on port 443"
}
