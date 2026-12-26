provider "cloudflare" {}

# Random secret for Cloudflare Tunnel encryption
resource "random_id" "tunnel_secret" {
  byte_length = 32
}

# Cloudflare Zero Trust Tunnel (outbound-only encrypted tunnel)
resource "cloudflare_zero_trust_tunnel_cloudflared" "encore" {
  account_id = var.cloudflare_account_id
  name       = "encore-production-tunnel"
  secret     = random_id.tunnel_secret.b64_std
}

# Tunnel ingress configuration routing domains directly to app container port 3000
resource "cloudflare_zero_trust_tunnel_cloudflared_config" "encore" {
  account_id = var.cloudflare_account_id
  tunnel_id  = cloudflare_zero_trust_tunnel_cloudflared.encore.id

  config {
    warp_routing {
      enabled = false
    }

    dynamic "ingress_rule" {
      for_each = var.domains
      content {
        hostname = ingress_rule.value
        service  = "http://127.0.0.1:3000"
      }
    }

    # Catch-all rule (required by Cloudflare Tunnel)
    ingress_rule {
      service = "http_status:404"
    }
  }
}

# DNSSEC: Cryptographically signs DNS records to prevent spoofing & cache poisoning
resource "cloudflare_zone_dnssec" "encore" {
  zone_id = var.cloudflare_zone_id
}

# DNS records pointing configured domains to the Cloudflare Tunnel
resource "cloudflare_record" "encore" {
  for_each = toset(var.domains)
  zone_id  = lookup(var.domain_zone_ids, each.value, var.cloudflare_zone_id)
  name     = each.value
  content  = "${cloudflare_zero_trust_tunnel_cloudflared.encore.id}.cfargotunnel.com"
  type     = "CNAME"
  proxied  = true
  ttl      = 1 # Automatic when proxied
}

# Cloudflare Zero Trust Access Application gating Encore (Zone-level application)
resource "cloudflare_zero_trust_access_application" "encore" {
  count                     = var.domain == "" ? 0 : 1
  zone_id                   = var.cloudflare_zone_id
  name                      = "Encore Gate"
  domain                    = var.domain
  type                      = "self_hosted"
  session_duration          = var.session_duration
  auto_redirect_to_identity = false

  cors_headers {
    allowed_origins   = [for d in var.domains : "https://${d}"]
    allow_all_methods = true
    allow_all_headers = true
    allow_credentials = true
  }
}

# The gate became optional when the apex moved to the marketing site; keep
# existing state addresses.
moved {
  from = cloudflare_zero_trust_access_application.encore
  to   = cloudflare_zero_trust_access_application.encore[0]
}

moved {
  from = cloudflare_zero_trust_access_policy.evaluators
  to   = cloudflare_zero_trust_access_policy.evaluators[0]
}

moved {
  from = cloudflare_zero_trust_access_policy.oauth_callback_bypass
  to   = cloudflare_zero_trust_access_policy.oauth_callback_bypass[0]
}

# Cloudflare Zero Trust Access Policy: Allow authenticated evaluators
resource "cloudflare_zero_trust_access_policy" "evaluators" {
  count          = length(cloudflare_zero_trust_access_application.encore)
  application_id = cloudflare_zero_trust_access_application.encore[count.index].id
  zone_id        = var.cloudflare_zone_id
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
  count          = length(cloudflare_zero_trust_access_application.encore)
  application_id = cloudflare_zero_trust_access_application.encore[count.index].id
  zone_id        = var.cloudflare_zone_id
  name           = "OAuth Callbacks Bypass"
  decision       = "bypass"
  precedence     = 2

  include {
    everyone = true
  }
}

# HTTP Response Headers Transform Ruleset: Injects security headers & strips server fingerprint
resource "cloudflare_ruleset" "security_headers" {
  zone_id     = var.cloudflare_zone_id
  name        = "Encore HTTP Security Headers"
  description = "Injects strict HTTP security headers and removes server fingerprint headers"
  kind        = "zone"
  phase       = "http_response_headers_transform"

  rules {
    action      = "rewrite"
    expression  = "true"
    description = "Add HSTS, nosniff, frame denial, referrer policy, permissions policy, and strip server headers"
    enabled     = true

    action_parameters {
      headers {
        name      = "Permissions-Policy"
        operation = "set"
        value     = "camera=(), microphone=(), geolocation=()"
      }
      headers {
        name      = "Referrer-Policy"
        operation = "set"
        value     = "strict-origin-when-cross-origin"
      }
      headers {
        name      = "Strict-Transport-Security"
        operation = "set"
        value     = "max-age=63072000; includeSubDomains; preload"
      }
      headers {
        name      = "X-Content-Type-Options"
        operation = "set"
        value     = "nosniff"
      }
      headers {
        name      = "X-Frame-Options"
        operation = "set"
        value     = "DENY"
      }
      headers {
        name      = "X-Powered-By"
        operation = "remove"
      }
    }
  }
}

# Rate Limiting Ruleset: Protects authentication and DJ recommendation endpoints from abuse
resource "cloudflare_ruleset" "rate_limiting" {
  count       = var.enable_rate_limiting ? 1 : 0
  zone_id     = var.cloudflare_zone_id
  name        = "Encore Edge Rate Limiting"
  description = "Protects sensitive auth endpoints and DJ recommendation generation from abuse"
  kind        = "zone"
  phase       = "http_ratelimit"

  rules {
    action      = "block"
    expression  = "(http.request.uri.path wildcard \"/api/auth/*\")"
    description = "Rate limit authentication endpoints"
    enabled     = true

    ratelimit {
      characteristics     = ["cf.colo.id", "ip.src"]
      period              = 60
      requests_per_period = 10
      mitigation_timeout  = 60
    }
  }

  rules {
    action      = "block"
    expression  = "(http.request.uri.path eq \"/api/party/recommendation\")"
    description = "Rate limit DJ recommendation endpoint"
    enabled     = true

    ratelimit {
      characteristics     = ["cf.colo.id", "ip.src"]
      period              = 60
      requests_per_period = 30
      mitigation_timeout  = 60
    }
  }
}
