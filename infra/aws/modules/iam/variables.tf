variable "project_name" {
  type        = string
  description = "Project name"
}

variable "environment" {
  type        = string
  description = "Environment name"
}

variable "github_repo" {
  type        = string
  default     = "jwilliams99/corto-challenge"
  description = "GitHub repository name (owner/repo) for OIDC trust policy"
}

variable "github_branch" {
  type        = string
  default     = "main"
  description = "Allowed GitHub branch for OIDC deployments"
}
