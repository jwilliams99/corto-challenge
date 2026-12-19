output "cluster_id" {
  value       = aws_ecs_cluster.main.id
  description = "ECS Cluster ID"
}

output "cluster_name" {
  value       = aws_ecs_cluster.main.name
  description = "ECS Cluster Name"
}

output "app_task_definition_arn" {
  value       = aws_ecs_task_definition.app.arn
  description = "ECS Task Definition ARN for Encore App"
}

output "postgres_task_definition_arn" {
  value       = aws_ecs_task_definition.postgres.arn
  description = "ECS Task Definition ARN for PostgreSQL"
}
