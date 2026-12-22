variable "execution_scope" {
  type = object({
    account_id = string
    region     = string
  })
}

locals {
  trust = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ecs-tasks.amazonaws.com" }
      Action    = "sts:AssumeRole"
      Condition = {
        StringEquals = { "aws:SourceAccount" = var.execution_scope.account_id }
        ArnLike      = { "aws:SourceArn" = "arn:aws:ecs:${var.execution_scope.region}:${var.execution_scope.account_id}:*" }
      }
    }]
  })
}

resource "aws_iam_role" "execution" {
  for_each           = local.workloads
  name               = "${local.prefix}-${each.key}-execution"
  assume_role_policy = local.trust
}

resource "aws_iam_role_policy" "execution" {
  for_each = local.workloads
  name     = "launch"
  role     = aws_iam_role.execution[each.key].name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = concat([
      {
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "${each.key == "postgres" ? aws_cloudwatch_log_group.postgres[0].arn : aws_cloudwatch_log_group.app[0].arn}:log-stream:*"
      },
      {
        Effect   = "Allow"
        Action   = "secretsmanager:GetSecretValue"
        Resource = [each.key == "postgres" ? var.demo_db_secret_arn : var.app_secrets_arn]
      }
      ], [
      # ECR's authorisation API has no resource-level permission.
      { Effect = "Allow", Action = ["ecr:GetAuthorizationToken"], Resource = "*" },
      { Effect = "Allow", Action = ["ecr:BatchCheckLayerAvailability", "ecr:GetDownloadUrlForLayer", "ecr:BatchGetImage"], Resource = var.repository_arn }
    ])
  })
}

resource "aws_iam_role" "writer" {
  count              = var.runtime_enabled ? 1 : 0
  name               = "${local.prefix}-postgres-writer"
  assume_role_policy = local.trust
}

resource "aws_iam_role_policy" "writer" {
  count = var.runtime_enabled ? 1 : 0
  role  = aws_iam_role.writer[0].name
  name  = "mount-postgres"
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["elasticfilesystem:ClientMount", "elasticfilesystem:ClientWrite"]
      Resource = var.efs_file_system_arn
      Condition = {
        StringEquals = { "elasticfilesystem:AccessPointArn" = var.efs_access_point_arn }
        Bool         = { "aws:SecureTransport" = "true" }
      }
    }]
  })
}

# Override default anonymous EFS access. Explicit denies also constrain any
# future identity policies. File system administration is outside these actions.
resource "aws_efs_file_system_policy" "writer" {
  count          = var.runtime_enabled ? 1 : 0
  file_system_id = var.efs_file_system_id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = concat([{
      Effect    = "Allow"
      Principal = { AWS = aws_iam_role.writer[0].arn }
      Action    = ["elasticfilesystem:ClientMount", "elasticfilesystem:ClientWrite"]
      Resource  = var.efs_file_system_arn
      Condition = {
        StringEquals = { "elasticfilesystem:AccessPointArn" = var.efs_access_point_arn }
        Bool         = { "aws:SecureTransport" = "true" }
      }
      }], [for condition in [
      { BoolIfExists = { "aws:SecureTransport" = "false" } },
      { ArnNotEquals = { "aws:PrincipalArn" = aws_iam_role.writer[0].arn } },
      { ArnNotEquals = { "elasticfilesystem:AccessPointArn" = var.efs_access_point_arn } }
      ] : {
      Effect    = "Deny"
      Principal = "*"
      Action    = ["elasticfilesystem:ClientMount", "elasticfilesystem:ClientWrite", "elasticfilesystem:ClientRootAccess"]
      Resource  = var.efs_file_system_arn
      Condition = condition
    }])
  })
}
