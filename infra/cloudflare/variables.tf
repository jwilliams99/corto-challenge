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
  default     = "hitsbyencore.com"
  description = "Primary domain name for Encore (e.g. hitsbyencore.com)"
}

variable "domains" {
  type        = list(string)
  default     = ["hitsbyencore.com", "dancewithencore.com"]
  description = "List of domain names for Encore"
}

variable "domain_zone_ids" {
  type        = map(string)
  default     = {}
  description = "Optional mapping of domain names to Cloudflare Zone IDs for multi-zone deployments. Falls back to cloudflare_zone_id if not mapped."
}

variable "alb_dns_name" {
  type        = string
  default     = ""
  description = "Optional legacy DNS name of ALB (superseded by Cloudflare Tunnel)"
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

variable "origin_secret_header" {
  type        = string
  default     = ""
  sensitive   = true
  description = "Shared secret header value sent by Cloudflare to ALB to authenticate origin requests (X-Encore-Origin-Secret)"
}

variable "enable_rate_limiting" {
  type        = bool
  default     = false
  description = "Enable edge WAF rate limiting ruleset (requires Zone WAF Edit permission on API token)"
}
