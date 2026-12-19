output "access_application_id" {
  value       = cloudflare_zero_trust_access_application.encore.id
  description = "ID of the Cloudflare Access application gating Encore"
}

output "access_domain" {
  value       = cloudflare_zero_trust_access_application.encore.domain
  description = "Gated domain name for Encore"
}
