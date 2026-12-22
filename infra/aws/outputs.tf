output "kms_key_arn" {
  value       = module.kms.kms_key_arn
  description = "KMS Key ARN for encryption at rest"
}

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

output "alb_id" {
  value       = one(module.alb[*].alb_id)
  description = "ALB ID"
}

output "alb_dns_name" {
  value       = one(module.alb[*].alb_dns_name)
  description = "DNS name of the Application Load Balancer"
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

output "efs_file_system_id" {
  value       = one(module.efs[*].file_system_id)
  description = "EFS File System ID"
}

output "efs_postgres_access_point_id" {
  value       = one(module.efs[*].access_point_id)
  description = "EFS Access Point ID for PostgreSQL container"
}

output "waf_web_acl_id" {
  value       = one(module.waf[*].web_acl_id)
  description = "AWS WAF WebACL ID"
}

output "ecr_repository_url" {
  value       = module.ecr.repository_url
  description = "ECR Repository URL for Encore App"
}

output "ecs_cluster_name" {
  value       = module.ecs.cluster_name
  description = "ECS Cluster Name"
}

output "ecs_execution_role_arn" {
  value       = one(module.iam[*].ecs_execution_role_arn)
  description = "ECS Task Execution Role ARN"
}

output "ecs_task_role_arn" {
  value       = one(module.iam[*].ecs_task_role_arn)
  description = "ECS Task Role ARN"
}

output "github_deploy_role_arn" {
  value       = one(module.iam[*].github_deploy_role_arn)
  description = "GitHub Actions OIDC Deployment Role ARN"
}

output "app_secrets_arn" {
  value       = one(module.secrets[*].app_secrets_arn)
  description = "ARN of Application Secrets in AWS Secrets Manager"
}

output "db_secrets_arn" {
  value       = one(module.secrets[*].db_secrets_arn)
  description = "ARN of Database Secrets in AWS Secrets Manager"
}
