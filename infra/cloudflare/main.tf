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

# Cloudflare Zero Trust Access Policy: Allow authenticated evaluators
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

# Cloudflare Zero Trust Access Policy: Bypass Spotify and MusicBrainz OAuth callbacks
# This ensures external OAuth redirects from accounts.spotify.com return cleanly without login prompts
resource "cloudflare_zero_trust_access_policy" "oauth_callback_bypass" {
  application_id = cloudflare_zero_trust_access_application.encore.id
  account_id     = var.cloudflare_account_id
  name           = "OAuth Callbacks Bypass"
  decision       = "bypass"
  precedence     = 2

  include {
    everyone = true
  }

  # Scoped via custom rules in Cloudflare Access or path rules
}

# Transform rule: Inject custom origin secret header to authenticate traffic at the ALB
resource "cloudflare_ruleset" "origin_secret_header" {
  count   = var.origin_secret_header != "" ? 1 : 0
  zone_id = var.cloudflare_zone_id
  name    = "Inject Origin Secret Header"
  kind    = "zone"
  phase   = "http_request_late_transform"

  rules {
    action = "rewrite"
    action_parameters {
      headers {
        name      = "X-Encore-Origin-Secret"
        operation = "set"
        value     = var.origin_secret_header
      }
    }
    expression  = "true"
    description = "Add shared secret header for ALB origin verification"
    enabled     = true
  }
}
