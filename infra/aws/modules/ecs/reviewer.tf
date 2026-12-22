# Preserve the original reviewer revision and model the exact one-off release
# only with the existing reviewed connector configuration.
variable "reviewer_release" {
  type = object({
    app_digest        = string
    active_app_digest = optional(string)
    connector_digest  = optional(string)
    oauth_arn         = optional(string)
    tunnel_arn        = optional(string)
  })
  default = null
  validation {
    condition = var.reviewer_release == null ? true : (
      var.reviewer_release.app_digest == "sha256:53d9c5cb62c619ca3365afb92311ef2d8217cd1d218accd25805b705ece7076d" &&
      (var.reviewer_release.active_app_digest == null || (
        var.reviewer_release.active_app_digest == "sha256:504f2e6f14fc7dfae65c9653bbf0da5d0988a629ce91445b8db99af8314b974c" &&
        var.reviewer_release.connector_digest != null
      )) &&
      (var.reviewer_release.connector_digest == null ? (
        var.reviewer_release.oauth_arn == null && var.reviewer_release.tunnel_arn == null
        ) : (
        var.reviewer_release.connector_digest == "sha256:09f0a28eec4ec507907c7e4dd49a026ca0ea9d6d4e3526cd413f71ad6b8e75a2" &&
        can(regex("^arn:aws:secretsmanager:ap-southeast-2:[0-9]{12}:secret:encore-production-app-secrets-[a-zA-Z0-9]{6}$", var.reviewer_release.oauth_arn)) &&
        can(regex("^arn:aws:secretsmanager:ap-southeast-2:[0-9]{12}:secret:encore-demo-tunnel-[a-zA-Z0-9]{6}$", var.reviewer_release.tunnel_arn))
      ))
    )
    error_message = "Use the reviewed rollback image. The running one-off image also requires the signed connector and approved secret references."
  }
}

locals {
  reviewer_enabled   = local.app_enabled && var.reviewer_release != null
  reviewer_connected = local.reviewer_enabled && try(var.reviewer_release.connector_digest, null) != null
  # Keep reviewer[0] bound to the rollback task; reviewer[1] adopts the live task.
  reviewer_app_digests = local.reviewer_enabled ? compact([var.reviewer_release.app_digest, var.reviewer_release.active_app_digest]) : []
  private_app          = local.reviewer_enabled ? jsondecode(aws_ecs_task_definition.app[0].container_definitions)[0] : null
  connector_metrics    = "127.0.0.1:20241"
  reviewer_origin      = "https://dancewithencore.com"
  provider_fields = [
    "SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET", "METABRAINZ_CLIENT_ID",
    "METABRAINZ_CLIENT_SECRET", "OPENROUTER_API_KEY", "OPENROUTER_MODEL"
  ]
  reviewer_callbacks = [
    { name = "SPOTIFY_REDIRECT_URI", value = "${local.reviewer_origin}/api/auth/spotify/callback" },
    { name = "METABRAINZ_REDIRECT_URI", value = "${local.reviewer_origin}/api/auth/musicbrainz/callback" }
  ]
}

# The launch role reads whole current secrets. ECS passes only the selected fields.
# Neither container gets an AWS role.
resource "aws_iam_role_policy" "reviewer" {
  count = local.reviewer_connected ? 1 : 0
  name  = "launch-reviewer"
  role  = aws_iam_role.execution["app"].name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "secretsmanager:GetSecretValue"
      Resource = [var.reviewer_release.oauth_arn, var.reviewer_release.tunnel_arn]
      Condition = {
        StringEquals = { "secretsmanager:VersionStage" = "AWSCURRENT" }
      }
    }]
  })
  lifecycle {
    precondition {
      condition = alltrue([
        for arn in [var.reviewer_release.oauth_arn, var.reviewer_release.tunnel_arn] :
        try(split(":", arn)[4] == var.execution_scope.account_id, false)
      ])
      error_message = "Reviewer credentials must belong to this account."
    }
  }
}

resource "aws_ecs_task_definition" "reviewer" {
  count                    = length(local.reviewer_app_digests)
  family                   = "${local.prefix}-app-reviewer"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = "256"
  memory                   = "512"
  execution_role_arn       = aws_iam_role.execution["app"].arn
  runtime_platform {
    cpu_architecture        = "ARM64"
    operating_system_family = "LINUX"
  }

  container_definitions = jsonencode(concat([
    merge(local.private_app, {
      image = "${var.repository_url}@${local.reviewer_app_digests[count.index]}"
      environment = concat([
        for item in local.private_app.environment :
        item.name == "ENCORE_DJ_DISCOVERY" && local.reviewer_connected ? merge(item, { value = "1" }) : item
      ], local.reviewer_connected ? local.reviewer_callbacks : [])
      secrets = concat(local.private_app.secrets, local.reviewer_connected ? [
        for field in local.provider_fields : {
          name      = field
          valueFrom = "${var.reviewer_release.oauth_arn}:${field}:AWSCURRENT:"
        }
      ] : [])
    })
    ], local.reviewer_connected ? [{
      name                   = "cloudflared"
      essential              = true
      readonlyRootFilesystem = true
      linuxParameters        = { capabilities = { add = [], drop = ["ALL"] } }
      user                   = "65532:65532"
      image                  = "${var.repository_url}@${var.reviewer_release.connector_digest}"
      command                = ["tunnel", "--no-autoupdate", "--protocol", "http2", "run"]
      environment            = [{ name = "TUNNEL_METRICS", value = local.connector_metrics }]
      dependsOn              = [{ containerName = "app", condition = "HEALTHY" }]
      secrets                = [{ name = "TUNNEL_TOKEN", valueFrom = "${var.reviewer_release.tunnel_arn}:TUNNEL_TOKEN:AWSCURRENT:" }]
      healthCheck = {
        command     = ["CMD", "/usr/local/bin/cloudflared", "tunnel", "--metrics", local.connector_metrics, "ready"]
        interval    = 30
        timeout     = 5
        retries     = 3
        startPeriod = 90
      }
  }] : []))

  lifecycle {
    create_before_destroy = true
  }
  depends_on = [aws_iam_role_policy.reviewer]
}
