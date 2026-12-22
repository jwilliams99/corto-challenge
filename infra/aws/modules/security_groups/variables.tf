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

variable "vpc_cidr" {
  type        = string
  default     = "10.0.0.0/16"
  description = "CIDR block of the VPC for internal routing"
}

variable "app_port" {
  type        = number
  default     = 3000
  description = "Port the application listens on"
}

# Cloudflare official published IPv4 CIDR blocks (https://www.cloudflare.com/ips/)
variable "alb_ingress_cidr_blocks" {
  type = list(string)
  default = [
    "173.245.48.0/20",
    "103.21.244.0/22",
    "103.22.200.0/22",
    "103.31.4.0/22",
    "141.101.64.0/18",
    "108.162.192.0/18",
    "190.93.240.0/20",
    "188.114.96.0/20",
    "197.234.240.0/22",
    "198.41.128.0/17",
    "162.158.0.0/15",
    "104.16.0.0/13",
    "104.24.0.0/14",
    "172.64.0.0/13",
    "131.0.72.0/22"
  ]
  description = "Allowed CIDR blocks for ALB ingress (defaults to Cloudflare edge IP ranges)"
}

variable "runtime_enabled" {
  type        = bool
  description = "Include runtime resources only in a separately approved rollout"
}

variable "reviewer_tunnel" {
  type        = bool
  default     = false
  description = "Permit the dedicated HTTP/2 connector to reach Cloudflare"
}
