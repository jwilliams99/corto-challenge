output "app_secrets_arn" {
  value       = aws_secretsmanager_secret.app.arn
  description = "ARN of the application secrets container in Secrets Manager"
}

output "db_secrets_arn" {
  value       = aws_secretsmanager_secret.db.arn
  description = "ARN of the database secrets container in Secrets Manager"
}
