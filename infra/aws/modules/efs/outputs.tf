output "file_system_id" {
  value       = aws_efs_file_system.postgres.id
  description = "EFS File System ID"
}

output "file_system_arn" {
  value       = aws_efs_file_system.postgres.arn
  description = "EFS File System ARN"
}

output "access_point_id" {
  value       = aws_efs_access_point.postgres.id
  description = "EFS Access Point ID for PostgreSQL container"
}

output "access_point_arn" {
  value       = aws_efs_access_point.postgres.arn
  description = "EFS Access Point ARN"
}
