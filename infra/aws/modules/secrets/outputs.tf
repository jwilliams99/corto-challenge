output "app_secrets_arn" {
  value       = data.aws_secretsmanager_secret.existing["app"].arn
  description = "ARN of the application secrets container in Secrets Manager"
}

output "db_secrets_arn" {
  value       = data.aws_secretsmanager_secret.existing["db"].arn
  description = "ARN of the database secrets container in Secrets Manager"
}
