# KMS-encrypted Secret Container for Application Credentials
# Values are NOT hardcoded in Terraform state. They are populated via AWS CLI or Console.
resource "aws_secretsmanager_secret" "app" {
  name                    = "${var.project_name}-${var.environment}-app-secrets"
  description             = "Application secrets for ${var.project_name}-${var.environment} (SPOTIFY_*, OPENROUTER_*, ENCORE_TOKEN_KEY)"
  kms_key_id              = var.kms_key_arn
  recovery_window_in_days = 0

  tags = {
    Name = "${var.project_name}-${var.environment}-app-secrets"
  }
}

# KMS-encrypted Secret Container for Database Credentials (isolated from application secret container)
resource "aws_secretsmanager_secret" "db" {
  name                    = "${var.project_name}-${var.environment}-db-secrets"
  description             = "PostgreSQL database secrets for ${var.project_name}-${var.environment}"
  kms_key_id              = var.kms_key_arn
  recovery_window_in_days = 0

  tags = {
    Name = "${var.project_name}-${var.environment}-db-secrets"
  }
}

# Scoped IAM Policy allowing ECS Task Execution Role to read and decrypt these specific secrets
resource "aws_iam_policy" "ecs_secrets_access" {
  name        = "${var.project_name}-${var.environment}-ecs-secrets-policy"
  description = "Allows ECS Task Execution Role to fetch and decrypt application and database secrets"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "SecretsManagerAccess"
        Effect = "Allow"
        Action = [
          "secretsmanager:GetSecretValue"
        ]
        Resource = [
          aws_secretsmanager_secret.app.arn,
          aws_secretsmanager_secret.db.arn
        ]
      },
      {
        Sid    = "KMSDecryptAccess"
        Effect = "Allow"
        Action = [
          "kms:Decrypt"
        ]
        Resource = var.kms_key_arn
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "ecs_secrets_access" {
  role       = var.ecs_execution_role_name
  policy_arn = aws_iam_policy.ecs_secrets_access.arn
}
