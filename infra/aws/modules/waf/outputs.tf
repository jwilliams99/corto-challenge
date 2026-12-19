output "web_acl_id" {
  value       = aws_wafv2_web_acl.main.id
  description = "AWS WAF WebACL ID"
}

output "web_acl_arn" {
  value       = aws_wafv2_web_acl.main.arn
  description = "AWS WAF WebACL ARN"
}
