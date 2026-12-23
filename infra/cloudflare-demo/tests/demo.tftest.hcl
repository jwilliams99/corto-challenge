mock_provider "cloudflare" {
  mock_data "cloudflare_zone" {
    defaults = {
      name       = "dancewithencore.com"
      account_id = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
      status     = "active"
      paused     = false
    }
  }
  mock_resource "cloudflare_zero_trust_access_application" {
    defaults = {
      id  = "00000000-0000-4000-8000-000000000001"
      aud = "primary-audience"
    }
  }
  mock_resource "cloudflare_zero_trust_access_policy" {
    defaults = { id = "00000000-0000-4000-8000-000000000002" }
  }
  mock_data "cloudflare_zero_trust_access_application" {
    defaults = {
      id  = "00000000-0000-4000-8000-000000000001"
      aud = "primary-audience"
    }
  }
  mock_data "cloudflare_zero_trust_tunnel_cloudflared" {
    defaults = {
      id            = "00000000-0000-4000-8000-000000000003"
      tunnel_type   = "cfd_tunnel"
      remote_config = true
      status        = "inactive"
    }
  }
}

variables {
  account_id        = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  zone_ids          = { "dancewithencore.com" = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }
  team_name         = "fixture-team"
  reviewer_group_id = "00000000-0000-4000-8000-000000000004"
  login_provider_id = "00000000-0000-4000-8000-000000000005"
}

run "primary_gate_only" {
  command = apply
  assert {
    condition = (
      length(data.cloudflare_zone.owned) == 1 &&
      length(cloudflare_zero_trust_access_application.demo) == 1 &&
      length(cloudflare_zero_trust_access_policy.reviewers) == 1 &&
      length(cloudflare_zero_trust_tunnel_cloudflared_config.demo) == 0 &&
      length(cloudflare_record.demo) == 0
    )
    error_message = "Only the primary reviewer gate can be created without a separately verified app and tunnel."
  }
  assert {
    condition = alltrue([
      for host, app in cloudflare_zero_trust_access_application.demo :
      host == "dancewithencore.com" && app.zone_id == var.zone_ids[host] && app.domain == host &&
      app.type == "self_hosted" && !app.options_preflight_bypass && !app.allow_authenticate_via_warp &&
      one(app.allowed_idps) == var.login_provider_id &&
      cloudflare_zero_trust_access_policy.reviewers[host].zone_id == var.zone_ids[host] &&
      cloudflare_zero_trust_access_policy.reviewers[host].application_id == app.id &&
      cloudflare_zero_trust_access_policy.reviewers[host].decision == "allow" &&
      one(one(cloudflare_zero_trust_access_policy.reviewers[host].include).group) == var.reviewer_group_id &&
      !try(one(cloudflare_zero_trust_access_policy.reviewers[host].include).everyone == true, false)
    ])
    error_message = "Every path must require the approved login method and named reviewer group."
  }
}

run "no_alias" {
  command = plan
  variables {
    zone_ids = {
      "dancewithencore.com" = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
      "hitsbyencore.com"    = "cccccccccccccccccccccccccccccccc"
    }
  }
  expect_failures = [var.zone_ids]
}

run "wrong_zone" {
  command = plan
  override_data {
    target = data.cloudflare_zone.owned["dancewithencore.com"]
    values = {
      name       = "hitsbyencore.com"
      account_id = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
      status     = "active"
      paused     = false
    }
  }
  expect_failures = [data.cloudflare_zone.owned["dancewithencore.com"]]
}

run "wrong_account" {
  command = plan
  variables { account_id = "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee" }
  expect_failures = [data.cloudflare_zone.owned["dancewithencore.com"]]
}

run "no_wildcard_group" {
  command = plan
  variables { reviewer_group_id = "*" }
  expect_failures = [var.reviewer_group_id]
}

run "no_blank_login" {
  command = plan
  variables { login_provider_id = "" }
  expect_failures = [var.login_provider_id]
}

run "no_early_dns" {
  command = plan
  variables { publish_dns = true }
  expect_failures = [var.publish_dns]
}

run "route_after_verification" {
  command = apply
  variables {
    verified_route = {
      application_id = "00000000-0000-4000-8000-000000000001"
      policy_id      = "00000000-0000-4000-8000-000000000002"
      tunnel_id      = "00000000-0000-4000-8000-000000000003"
    }
  }
  assert {
    condition = (
      length(cloudflare_record.demo) == 0 &&
      length(cloudflare_zero_trust_tunnel_cloudflared_config.demo) == 1 &&
      data.cloudflare_zero_trust_tunnel_cloudflared.dedicated[0].name == "encore-demo-tunnel" &&
      cloudflare_zero_trust_tunnel_cloudflared_config.demo[0].tunnel_id == var.verified_route.tunnel_id &&
      length(cloudflare_zero_trust_tunnel_cloudflared_config.demo[0].config[0].ingress_rule) == 2 &&
      cloudflare_zero_trust_tunnel_cloudflared_config.demo[0].config[0].ingress_rule[0].hostname == "dancewithencore.com" &&
      cloudflare_zero_trust_tunnel_cloudflared_config.demo[0].config[0].ingress_rule[0].service == "http://127.0.0.1:3000" &&
      cloudflare_zero_trust_tunnel_cloudflared_config.demo[0].config[0].ingress_rule[0].origin_request[0].access[0].required &&
      cloudflare_zero_trust_tunnel_cloudflared_config.demo[0].config[0].ingress_rule[0].origin_request[0].access[0].team_name == var.team_name &&
      one(cloudflare_zero_trust_tunnel_cloudflared_config.demo[0].config[0].ingress_rule[0].origin_request[0].access[0].aud_tag) == "primary-audience" &&
      cloudflare_zero_trust_tunnel_cloudflared_config.demo[0].config[0].ingress_rule[1].service == "http_status:404"
    )
    error_message = "Only the verified primary audience can reach Encore. All other hostnames must receive 404."
  }
}

run "reject_different_tunnel" {
  command = plan
  variables { verified_route = {
    application_id = "00000000-0000-4000-8000-000000000001"
    policy_id      = "00000000-0000-4000-8000-000000000002"
    tunnel_id      = "00000000-0000-4000-8000-000000000099"
  } }
  expect_failures = [data.cloudflare_zero_trust_tunnel_cloudflared.dedicated[0]]
}

run "reject_other_gate" {
  command = plan
  variables { verified_route = {
    application_id = "00000000-0000-4000-8000-000000000099"
    policy_id      = "00000000-0000-4000-8000-000000000002"
    tunnel_id      = "00000000-0000-4000-8000-000000000003"
  } }
  expect_failures = [data.cloudflare_zero_trust_access_application.existing[0]]
}

run "reject_stale_policy" {
  command = plan
  variables { verified_route = {
    application_id = "00000000-0000-4000-8000-000000000001"
    policy_id      = "00000000-0000-4000-8000-000000000099"
    tunnel_id      = "00000000-0000-4000-8000-000000000003"
  } }
  expect_failures = [cloudflare_zero_trust_tunnel_cloudflared_config.demo[0]]
}

run "reject_offline_publication" {
  command = plan
  variables {
    verified_route = {
      application_id = "00000000-0000-4000-8000-000000000001"
      policy_id      = "00000000-0000-4000-8000-000000000002"
      tunnel_id      = "00000000-0000-4000-8000-000000000003"
    }
    publish_dns = true
  }
  expect_failures = [data.cloudflare_zero_trust_tunnel_cloudflared.dedicated[0]]
}

run "publish_primary_only" {
  command = plan
  variables {
    verified_route = {
      application_id = "00000000-0000-4000-8000-000000000001"
      policy_id      = "00000000-0000-4000-8000-000000000002"
      tunnel_id      = "00000000-0000-4000-8000-000000000003"
    }
    publish_dns = true
  }
  override_data {
    target = data.cloudflare_zero_trust_tunnel_cloudflared.dedicated[0]
    values = {
      id            = "00000000-0000-4000-8000-000000000003"
      tunnel_type   = "cfd_tunnel"
      remote_config = true
      status        = "healthy"
    }
  }
  assert {
    condition     = length(cloudflare_zero_trust_tunnel_cloudflared_config.demo[0].config[0].warp_routing) == 0
    error_message = "Keep private routing absent so publication cannot rewrite the active connector."
  }
  assert {
    condition = length(cloudflare_record.demo) == 1 && alltrue([
      for host, record in cloudflare_record.demo :
      host == "dancewithencore.com" && record.zone_id == var.zone_ids[host] && record.name == host &&
      record.type == "CNAME" && record.content == "${var.verified_route.tunnel_id}.cfargotunnel.com" &&
      record.proxied && !record.allow_overwrite
    ])
    error_message = "Only the proxied primary can be published and existing DNS records must be preserved."
  }
}
