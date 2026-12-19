output "vpc_id" {
  value       = module.vpc.vpc_id
  description = "ID of the VPC"
}

output "public_subnet_ids" {
  value       = module.vpc.public_subnet_ids
  description = "IDs of the public subnets"
}

output "private_subnet_ids" {
  value       = module.vpc.private_subnet_ids
  description = "IDs of the private subnets"
}

output "alb_security_group_id" {
  value       = module.security_groups.alb_security_group_id
  description = "Security group ID for the Application Load Balancer"
}

output "app_security_group_id" {
  value       = module.security_groups.app_security_group_id
  description = "Security group ID for the ECS Fargate application service"
}

output "postgres_security_group_id" {
  value       = module.security_groups.postgres_security_group_id
  description = "Security group ID for PostgreSQL container"
}

output "efs_security_group_id" {
  value       = module.security_groups.efs_security_group_id
  description = "Security group ID for Amazon EFS mount targets"
}
