output "alb_security_group_id" {
  value       = one(aws_security_group.alb[*].id)
  description = "Security group ID for Application Load Balancer"
}

output "app_security_group_id" {
  value       = aws_security_group.app.id
  description = "Security group ID for ECS Fargate application service"
}

output "postgres_security_group_id" {
  value       = aws_security_group.postgres.id
  description = "Security group ID for PostgreSQL container"
}

output "efs_security_group_id" {
  value       = aws_security_group.efs.id
  description = "Security group ID for EFS mount targets"
}
