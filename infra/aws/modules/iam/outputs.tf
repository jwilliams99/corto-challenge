output "ecs_execution_role_arn" {
  value       = aws_iam_role.ecs_execution.arn
  description = "ECS Task Execution Role ARN"
}

output "ecs_task_role_arn" {
  value       = aws_iam_role.ecs_task.arn
  description = "ECS Task Role ARN"
}

output "github_deploy_role_arn" {
  value       = aws_iam_role.github_deploy.arn
  description = "GitHub Actions OIDC Deploy Role ARN"
}

output "ecs_execution_role_name" {
  value       = aws_iam_role.ecs_execution.name
  description = "Execution role to attach the existing secret access policy to"
}
