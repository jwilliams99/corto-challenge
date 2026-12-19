output "kms_key_id" {
  value       = aws_kms_key.main.id
  description = "Customer managed KMS key ID"
}

output "kms_key_arn" {
  value       = aws_kms_key.main.arn
  description = "Customer managed KMS key ARN"
}

output "kms_alias_arn" {
  value       = aws_kms_alias.main.arn
  description = "KMS Key Alias ARN"
}
