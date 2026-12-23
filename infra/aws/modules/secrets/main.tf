# These secret containers predate this stack. Look up metadata only, never versions.
# AWS-managed Secrets Manager encryption needs no additional customer-key grant.
data "aws_secretsmanager_secret" "existing" {
  for_each = toset(["app", "db"])
  name     = "${var.project_name}-${var.environment}-${each.key}-secrets"

  lifecycle {
    postcondition {
      condition     = coalesce(self.kms_key_id, "alias/aws/secretsmanager") == "alias/aws/secretsmanager"
      error_message = "Unexpected secret encryption key. Review access before deploying."
    }
  }
}
