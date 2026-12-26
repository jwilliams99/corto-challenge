output "access_application_id" {
  value       = one(cloudflare_zero_trust_access_application.encore[*].id)
  description = "ID of the Cloudflare Access application gating Encore"
}

output "access_domain" {
  value       = one(cloudflare_zero_trust_access_application.encore[*].domain)
  description = "Gated domain name for Encore"
}

output "tunnel_id" {
  value       = cloudflare_zero_trust_tunnel_cloudflared.encore.id
  description = "ID of the Cloudflare Zero Trust Tunnel"
}

output "tunnel_token" {
  value       = cloudflare_zero_trust_tunnel_cloudflared.encore.tunnel_token
  sensitive   = true
  description = "Authentication token for cloudflared agent in ECS"
}
