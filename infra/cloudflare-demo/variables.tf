variable "account_id" {
  type     = string
  nullable = false
  validation {
    condition     = can(regex("^[a-f0-9]{32}$", var.account_id))
    error_message = "Provide the Cloudflare account ID."
  }
}

variable "zone_ids" {
  type     = map(string)
  nullable = false
  validation {
    condition = (
      keys(var.zone_ids) == tolist(["dancewithencore.com"]) &&
      alltrue([for id in values(var.zone_ids) : can(regex("^[0-9a-f]{32}$", id))])
    )
    error_message = "This stage accepts only the primary dancewithencore.com zone ID."
  }
}

variable "reviewer_group_id" {
  type        = string
  nullable    = false
  description = "ID of the independently verified named-email reviewer group. Do not supply email addresses."
  validation {
    condition     = can(regex("^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$", var.reviewer_group_id))
    error_message = "Supply the verified reviewer group UUID."
  }
}

variable "login_provider_id" {
  type        = string
  nullable    = false
  description = "Verified Cloudflare Access sign-in provider for reviewers, such as One-time PIN."
  validation {
    condition     = can(regex("^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$", var.login_provider_id))
    error_message = "Supply an approved sign-in provider UUID."
  }
}

variable "team_name" {
  type     = string
  nullable = false
  validation {
    condition     = can(regex("^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$", var.team_name))
    error_message = "Supply the Access team slug only."
  }
}

variable "verified_route" {
  type = object({
    application_id = string
    policy_id      = string
    tunnel_id      = string
  })
  default     = null
  description = "IDs verified after independent inspection of the deployed reviewer gate and dedicated tunnel."
  validation {
    condition = var.verified_route == null ? true : (
      length(distinct(values(var.verified_route))) == 3 &&
      alltrue([for id in values(var.verified_route) : can(regex("^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$", id))])
    )
    error_message = "Verify three distinct application, policy and tunnel UUIDs."
  }
}

variable "publish_dns" {
  type        = bool
  nullable    = false
  default     = false
  description = "Enable only after independent review, private health checks and callback registration."
  validation {
    condition     = !var.publish_dns || var.verified_route != null
    error_message = "DNS requires a separately verified gate and tunnel."
  }
}
