variable "project_name" {
  type        = string
  description = "Project name"
}

variable "environment" {
  type        = string
  description = "Environment name"
}

variable "domain" {
  type        = string
  description = "Primary root domain name for ACM certificate (e.g. hitsbyencore.com)"
}

variable "additional_domains" {
  type        = list(string)
  default     = ["dancewithencore.com"]
  description = "Additional domain names to include in ACM SANs (e.g. dancewithencore.com)"
}

variable "cloudflare_zone_id" {
  type        = string
  description = "Cloudflare Zone ID for DNS validation"
}

variable "domain_zone_ids" {
  type        = map(string)
  default     = {}
  description = "Optional mapping of domain names to Cloudflare Zone IDs for DNS validation"
}
