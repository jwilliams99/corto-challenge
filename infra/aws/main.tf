# R5 enables only the protected tunnel. The direct production edge stays disabled.
locals {
  runtime_enabled = false
  private_staging = true
  # Code review gates each transition. Do not enable a connector via CLI flags.
  reviewer_signin           = true
  reviewer_connector_digest = "sha256:09f0a28eec4ec507907c7e4dd49a026ca0ea9d6d4e3526cd413f71ad6b8e75a2"
  reviewer_connected        = local.reviewer_signin && local.reviewer_connector_digest != null

  demo_enabled = true
  app_release = {
    digest = "sha256:8c5f14151785fe64da5160949a2496a0fd06cf10a3d9dac954693d4af442539b"
  }
}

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
  count  = local.runtime_enabled ? 1 : 0
  source = "./modules/acm"

  project_name       = var.project_name
  environment        = var.environment
  domain             = var.domain
  additional_domains = var.additional_domains
  cloudflare_zone_id = var.cloudflare_zone_id
  domain_zone_ids    = var.domain_zone_ids
}

module "kms" {
  runtime_enabled = local.private_staging
  source          = "./modules/kms"

  project_name = var.project_name
  environment  = var.environment
}

module "vpc" {
  runtime_enabled = local.runtime_enabled
  demo_enabled    = local.demo_enabled
  source          = "./modules/vpc"

  project_name         = var.project_name
  environment          = var.environment
  vpc_cidr             = var.vpc_cidr
  public_subnet_cidrs  = var.public_subnet_cidrs
  private_subnet_cidrs = var.private_subnet_cidrs
  availability_zones   = var.availability_zones
}

module "vpc_flow_logs" {
  count  = local.runtime_enabled ? 1 : 0
  source = "./modules/vpc_flow_logs"

  project_name = var.project_name
  environment  = var.environment
  vpc_id       = module.vpc.vpc_id
  kms_key_arn  = module.kms.kms_key_arn
}

module "security_groups" {
  reviewer_tunnel = local.reviewer_connected
  runtime_enabled = local.runtime_enabled
  source          = "./modules/security_groups"

  project_name = var.project_name
  environment  = var.environment
  vpc_id       = module.vpc.vpc_id
  vpc_cidr     = var.vpc_cidr
}

module "efs" {
  count  = local.private_staging ? 1 : 0
  source = "./modules/efs"

  project_name          = var.project_name
  environment           = var.environment
  private_subnet_ids    = module.vpc.private_subnet_ids
  efs_security_group_id = module.security_groups.efs_security_group_id
  kms_key_arn           = module.kms.kms_key_arn
}

module "alb" {
  count  = local.runtime_enabled ? 1 : 0
  source = "./modules/alb"

  project_name          = var.project_name
  environment           = var.environment
  vpc_id                = module.vpc.vpc_id
  public_subnet_ids     = module.vpc.public_subnet_ids
  alb_security_group_id = module.security_groups.alb_security_group_id
  origin_secret_header  = var.origin_secret_header
  https_enabled         = true
  certificate_arn       = one(module.acm[*].certificate_arn)
}

module "waf" {
  count  = local.runtime_enabled ? 1 : 0
  source = "./modules/waf"

  project_name = var.project_name
  environment  = var.environment
  alb_arn      = one(module.alb[*].alb_arn)
}

module "ecr" {
  source = "./modules/ecr"

  project_name = var.project_name
  environment  = var.environment
  kms_key_arn  = module.kms.kms_key_arn
}

module "iam" {
  count  = local.runtime_enabled ? 1 : 0
  source = "./modules/iam"

  project_name  = var.project_name
  environment   = var.environment
  github_repo   = var.github_repo
  github_branch = var.github_branch
}

module "secrets" {
  count  = local.private_staging ? 1 : 0
  source = "./modules/secrets"

  project_name = var.project_name
  environment  = var.environment
}

# Resolve the launch trust boundary before ECS waits on storage and networking.
# Otherwise an egress change makes unchanged role policies unknown at plan time.
data "aws_caller_identity" "current" {}

module "ecs" {
  execution_scope = {
    account_id = data.aws_caller_identity.current.account_id
    region     = var.aws_region
  }
  runtime_enabled = local.private_staging
  source          = "./modules/ecs"

  project_name               = var.project_name
  environment                = var.environment
  private_subnet_ids         = module.vpc.private_subnet_ids
  app_security_group_id      = module.security_groups.app_security_group_id
  postgres_security_group_id = module.security_groups.postgres_security_group_id
  vpc_id                     = module.vpc.vpc_id
  efs_file_system_arn        = one(module.efs[*].file_system_arn)
  efs_access_point_arn       = one(module.efs[*].access_point_arn)
  repository_arn             = module.ecr.repository_arn
  repository_url             = module.ecr.repository_url
  database_ready             = local.demo_enabled
  demo_subnet_ids            = module.vpc.public_subnet_ids
  demo_db_secret_arn         = data.aws_secretsmanager_secret.demo["db"].arn
  app_release                = local.app_release
  reviewer_release = local.reviewer_signin ? {
    app_digest        = "sha256:53d9c5cb62c619ca3365afb92311ef2d8217cd1d218accd25805b705ece7076d"
    active_app_digest = "sha256:504f2e6f14fc7dfae65c9653bbf0da5d0988a629ce91445b8db99af8314b974c"
    connector_digest  = local.reviewer_connector_digest
    oauth_arn         = local.reviewer_connected ? one(module.secrets[*].app_secrets_arn) : null
    tunnel_arn        = one(data.aws_secretsmanager_secret.tunnel[*].arn)
  } : null
  depends_on          = [module.efs]
  kms_key_arn         = module.kms.kms_key_arn
  efs_file_system_id  = one(module.efs[*].file_system_id)
  efs_access_point_id = one(module.efs[*].access_point_id)

  app_secrets_arn = data.aws_secretsmanager_secret.demo["app"].arn
  db_secrets_arn  = one(module.secrets[*].db_secrets_arn)
}

# Values are supplied outside Terraform and fetched by the ECS agent at launch.
data "aws_secretsmanager_secret" "demo" {
  for_each = toset(["app", "db"])
  name     = "encore-demo-r4-${each.key}"
  lifecycle {
    postcondition {
      condition     = coalesce(self.kms_key_id, "alias/aws/secretsmanager") == "alias/aws/secretsmanager"
      error_message = "Review secret KMS access before release."
    }
  }
}

data "aws_secretsmanager_secret" "tunnel" {
  count = local.reviewer_connected ? 1 : 0
  name  = "encore-demo-tunnel"
  lifecycle {
    postcondition {
      condition     = coalesce(self.kms_key_id, "alias/aws/secretsmanager") == "alias/aws/secretsmanager"
      error_message = "Review the encryption key before granting reviewer access."
    }
  }
}
