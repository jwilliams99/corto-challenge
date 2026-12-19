variable "cloudflare_account_id" {
  type        = string
  description = "Cloudflare Account ID"
}

variable "cloudflare_zone_id" {
  type        = string
  description = "Cloudflare Zone ID for the domain"
}

variable "domain" {
  type        = string
  description = "Domain name for Encore (e.g. encore.example.com)"
}

variable "alb_dns_name" {
  type        = string
  description = "DNS name of the AWS Application Load Balancer origin"
}

variable "session_duration" {
  type        = string
  default     = "24h"
  description = "Cloudflare Access authenticated session duration"
}

variable "allowed_user_emails" {
  type        = list(string)
  default     = []
  description = "List of evaluator/reviewer emails allowed through Cloudflare Access"
}
