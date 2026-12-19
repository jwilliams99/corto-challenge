provider "cloudflare" {}

# DNS record pointing the domain to the AWS Application Load Balancer (proxied through Cloudflare edge)
resource "cloudflare_record" "encore" {
  zone_id = var.cloudflare_zone_id
  name    = var.domain
  value   = var.alb_dns_name
  type    = "CNAME"
  proxied = true
  ttl     = 1 # Automatic when proxied
}

# Cloudflare Zero Trust Access Application gating Encore
resource "cloudflare_zero_trust_access_application" "encore" {
  account_id                = var.cloudflare_account_id
  zone_id                   = var.cloudflare_zone_id
  name                      = "Encore Gate"
  domain                    = var.domain
  type                      = "self_hosted"
  session_duration          = var.session_duration
  auto_redirect_to_identity = false

  cors_headers {
    allow_all_methods = true
    allow_all_headers = true
    allow_credentials = true
  }
}

# Cloudflare Zero Trust Access Policy: Only allowed users can log in with credentials/OTP
resource "cloudflare_zero_trust_access_policy" "evaluators" {
  application_id = cloudflare_zero_trust_access_application.encore.id
  account_id     = var.cloudflare_account_id
  name           = "Encore Reviewers & Evaluators"
  decision       = "allow"
  precedence     = 1

  include {
    email = var.allowed_user_emails
  }
}
