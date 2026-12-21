variable "aws_region" {
  type        = string
  default     = "ap-southeast-2"
  description = "AWS region for Encore infrastructure"
}

variable "environment" {
  type        = string
  default     = "production"
  description = "Deployment environment name"
}

variable "project_name" {
  type        = string
  default     = "encore"
  description = "Project name tag"
}

variable "vpc_cidr" {
  type        = string
  default     = "10.0.0.0/16"
  description = "CIDR block for the VPC"
}

variable "public_subnet_cidrs" {
  type        = list(string)
  default     = ["10.0.1.0/24", "10.0.2.0/24"]
  description = "CIDR blocks for public subnets"
}

variable "private_subnet_cidrs" {
  type        = list(string)
  default     = ["10.0.10.0/24", "10.0.20.0/24"]
  description = "CIDR blocks for private subnets"
}

variable "availability_zones" {
  type        = list(string)
  default     = ["ap-southeast-2a", "ap-southeast-2b"]
  description = "Availability zones for subnets"
}

variable "github_repo" {
  type        = string
  default     = "jwilliams99/corto-challenge"
  description = "GitHub repository (owner/repo) for OIDC deployment role"
}

variable "github_branch" {
  type        = string
  default     = "main"
  description = "GitHub branch allowed to deploy via OIDC"
}

variable "origin_secret_header" {
  type        = string
  default     = ""
  sensitive   = true
  description = "Expected value of X-Encore-Origin-Secret header from Cloudflare"
}

variable "domain" {
  type        = string
  default     = "hitsbyencore.com"
  description = "Primary domain name for ACM public certificate"
}

variable "additional_domains" {
  type        = list(string)
  default     = ["dancewithencore.com"]
  description = "Additional domain names for ACM public certificate SANs"
}

variable "cloudflare_zone_id" {
  type        = string
  default     = "178f3dd55590a8903f2004ab3aea3570"
  description = "Cloudflare Zone ID for ACM DNS validation records"
}

variable "domain_zone_ids" {
  type        = map(string)
  default     = {}
  description = "Optional mapping of domain names to Cloudflare Zone IDs for multi-domain ACM validation"
}
