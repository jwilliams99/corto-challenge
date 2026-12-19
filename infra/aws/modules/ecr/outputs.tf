output "repository_url" {
  value       = aws_ecr_repository.app.repository_url
  description = "URL of the Amazon ECR repository"
}

output "repository_arn" {
  value       = aws_ecr_repository.app.arn
  description = "ARN of the Amazon ECR repository"
}

output "repository_name" {
  value       = aws_ecr_repository.app.name
  description = "Name of the Amazon ECR repository"
}
