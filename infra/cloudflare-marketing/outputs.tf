output "marketing_hostnames" {
  value       = sort([for d in cloudflare_pages_domain.marketing : d.domain])
  description = "Hostnames attached to the Pages project."
}

output "pages_target" {
  value       = local.pages_cname
  description = "The Pages hostname the marketing records point at."
}
