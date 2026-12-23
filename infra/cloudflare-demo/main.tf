locals {
  primary = "dancewithencore.com"
  route   = var.verified_route != null
}

data "cloudflare_zone" "owned" {
  for_each = var.zone_ids
  zone_id  = each.value
  lifecycle {
    postcondition {
      condition = (
        self.name == local.primary && self.account_id == var.account_id &&
        self.status == "active" && !self.paused
      )
      error_message = "Check active zone ownership and the primary hostname before planning the demo."
    }
  }
}

# A domain without a path covers all paths, including browser OAuth callbacks.
resource "cloudflare_zero_trust_access_application" "demo" {
  for_each                    = data.cloudflare_zone.owned
  zone_id                     = each.value.zone_id
  name                        = "Encore reviewers - ${each.key}"
  domain                      = each.key
  type                        = "self_hosted"
  session_duration            = "8h"
  allowed_idps                = [var.login_provider_id]
  allow_authenticate_via_warp = false
  options_preflight_bypass    = false
  http_only_cookie_attribute  = true
}

resource "cloudflare_zero_trust_access_policy" "reviewers" {
  for_each       = cloudflare_zero_trust_access_application.demo
  zone_id        = each.value.zone_id
  application_id = each.value.id
  name           = "Encore named reviewers"
  decision       = "allow"
  precedence     = 1
  include {
    group = [var.reviewer_group_id]
  }
}

# Look up the existing application independently before configuring any route.
data "cloudflare_zero_trust_access_application" "existing" {
  count   = local.route ? 1 : 0
  zone_id = var.zone_ids[local.primary]
  domain  = local.primary
  lifecycle {
    postcondition {
      condition     = self.id == var.verified_route.application_id && self.domain == local.primary && trimspace(self.aud) != ""
      error_message = "The previously reviewed primary Access application must already exist."
    }
  }
}

data "cloudflare_zero_trust_tunnel_cloudflared" "dedicated" {
  count      = local.route ? 1 : 0
  account_id = var.account_id
  name       = "encore-demo-tunnel"
  is_deleted = false
  lifecycle {
    postcondition {
      condition = (
        self.id == var.verified_route.tunnel_id && self.remote_config && self.tunnel_type == "cfd_tunnel" &&
        (var.publish_dns ? self.status == "healthy" : contains(["inactive", "healthy"], self.status))
      )
      error_message = "Verify the dedicated remotely managed demo tunnel. Publication requires a healthy connector."
    }
  }
}

resource "cloudflare_zero_trust_tunnel_cloudflared_config" "demo" {
  count      = local.route ? 1 : 0
  account_id = var.account_id
  tunnel_id  = data.cloudflare_zero_trust_tunnel_cloudflared.dedicated[0].id

  lifecycle {
    precondition {
      condition = (
        cloudflare_zero_trust_access_application.demo[local.primary].id == var.verified_route.application_id &&
        cloudflare_zero_trust_access_application.demo[local.primary].aud == data.cloudflare_zero_trust_access_application.existing[0].aud &&
        cloudflare_zero_trust_access_policy.reviewers[local.primary].id == var.verified_route.policy_id
      )
      error_message = "Recheck the deployed primary application, audience and reviewer policy before routing."
    }
  }

  config {
    # The provider omits disabled WARP routing on read. Keep this block absent.
    ingress_rule {
      hostname = local.primary
      service  = "http://127.0.0.1:3000"
      origin_request {
        http_host_header = local.primary
        access {
          required  = true
          team_name = var.team_name
          aud_tag   = [data.cloudflare_zero_trust_access_application.existing[0].aud]
        }
      }
    }
    ingress_rule {
      service = "http_status:404"
    }
  }
}

resource "cloudflare_record" "demo" {
  for_each        = var.publish_dns ? data.cloudflare_zone.owned : {}
  zone_id         = each.value.zone_id
  name            = each.key
  type            = "CNAME"
  content         = "${data.cloudflare_zero_trust_tunnel_cloudflared.dedicated[0].id}.cfargotunnel.com"
  proxied         = true
  ttl             = 1
  allow_overwrite = false
  depends_on      = [cloudflare_zero_trust_access_policy.reviewers, cloudflare_zero_trust_tunnel_cloudflared_config.demo]
}
