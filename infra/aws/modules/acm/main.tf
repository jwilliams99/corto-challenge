# Request public ACM certificate for root and wildcard domain
resource "aws_acm_certificate" "main" {
  domain_name       = var.domain
  validation_method = "DNS"

  subject_alternative_names = concat(
    ["*.${var.domain}"],
    [for d in var.additional_domains : d],
    [for d in var.additional_domains : "*.${d}"]
  )

  tags = {
    Name        = "${var.project_name}-${var.environment}-acm-cert"
    Environment = var.environment
  }

  lifecycle {
    create_before_destroy = true
  }
}

# Create DNS validation CNAME records in Cloudflare DNS for domains
resource "cloudflare_record" "acm_validation" {
  for_each = {
    for dvo in aws_acm_certificate.main.domain_validation_options : dvo.domain_name => {
      name   = dvo.resource_record_name
      record = dvo.resource_record_value
      type   = dvo.resource_record_type
      domain = trimprefix(dvo.domain_name, "*.")
    }
  }

  zone_id         = lookup(var.domain_zone_ids, each.value.domain, var.cloudflare_zone_id)
  name            = each.value.name
  content         = each.value.record
  type            = each.value.type
  proxied         = false
  ttl             = 60
  allow_overwrite = true
}

# Wait for ACM validation to be confirmed and issued by AWS
resource "aws_acm_certificate_validation" "main" {
  certificate_arn         = aws_acm_certificate.main.arn
  validation_record_fqdns = [for record in cloudflare_record.acm_validation : record.hostname]
}
