provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = var.project_name
      Environment = var.environment
      ManagedBy   = "terraform"
    }
  }
}

provider "cloudflare" {}

module "acm" {
  source = "./modules/acm"

  project_name       = var.project_name
  environment        = var.environment
  domain             = var.domain
  additional_domains = var.additional_domains
  cloudflare_zone_id = var.cloudflare_zone_id
  domain_zone_ids    = var.domain_zone_ids
}

module "kms" {
  source = "./modules/kms"

  project_name = var.project_name
  environment  = var.environment
}

module "vpc" {
  source = "./modules/vpc"

  project_name         = var.project_name
  environment          = var.environment
  vpc_cidr             = var.vpc_cidr
  public_subnet_cidrs  = var.public_subnet_cidrs
  private_subnet_cidrs = var.private_subnet_cidrs
  availability_zones   = var.availability_zones
}

module "vpc_flow_logs" {
  source = "./modules/vpc_flow_logs"

  project_name = var.project_name
  environment  = var.environment
  vpc_id       = module.vpc.vpc_id
  kms_key_arn  = module.kms.kms_key_arn
}

module "security_groups" {
  source = "./modules/security_groups"

  project_name = var.project_name
  environment  = var.environment
  vpc_id       = module.vpc.vpc_id
  vpc_cidr     = var.vpc_cidr
}

module "efs" {
  source = "./modules/efs"

  project_name          = var.project_name
  environment           = var.environment
  private_subnet_ids    = module.vpc.private_subnet_ids
  efs_security_group_id = module.security_groups.efs_security_group_id
  kms_key_arn           = module.kms.kms_key_arn
}

module "alb" {
  source = "./modules/alb"

  project_name          = var.project_name
  environment           = var.environment
  vpc_id                = module.vpc.vpc_id
  public_subnet_ids     = module.vpc.public_subnet_ids
  alb_security_group_id = module.security_groups.alb_security_group_id
  origin_secret_header  = var.origin_secret_header
  certificate_arn       = module.acm.certificate_arn
}

module "waf" {
  source = "./modules/waf"

  project_name = var.project_name
  environment  = var.environment
  alb_arn      = module.alb.alb_arn
}

module "ecr" {
  source = "./modules/ecr"

  project_name = var.project_name
  environment  = var.environment
  kms_key_arn  = module.kms.kms_key_arn
}

module "iam" {
  source = "./modules/iam"

  project_name  = var.project_name
  environment   = var.environment
  github_repo   = var.github_repo
  github_branch = var.github_branch
}

module "secrets" {
  source = "./modules/secrets"

  project_name            = var.project_name
  environment             = var.environment
  kms_key_arn             = module.kms.kms_key_arn
  ecs_execution_role_name = "${var.project_name}-${var.environment}-ecs-execution-role"
}

module "ecs" {
  source = "./modules/ecs"

  project_name               = var.project_name
  environment                = var.environment
  private_subnet_ids         = module.vpc.private_subnet_ids
  app_security_group_id      = module.security_groups.app_security_group_id
  postgres_security_group_id = module.security_groups.postgres_security_group_id
  target_group_arn           = module.alb.target_group_arn
  ecs_execution_role_arn     = module.iam.ecs_execution_role_arn
  ecs_task_role_arn          = module.iam.ecs_task_role_arn
  kms_key_arn                = module.kms.kms_key_arn
  efs_file_system_id         = module.efs.file_system_id
  efs_access_point_id        = module.efs.access_point_id
  app_image                  = "${module.ecr.repository_url}:latest"
  app_secrets_arn            = module.secrets.app_secrets_arn
  db_secrets_arn             = module.secrets.db_secrets_arn
}
