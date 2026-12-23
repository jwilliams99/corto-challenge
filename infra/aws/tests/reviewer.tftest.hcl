# Offline only. Terraform 1.9+ with the locked provider cache.
mock_provider "aws" {}

variables {
  execution_scope = {
    account_id = "000000000000"
    region     = "ap-southeast-2"
  }
  project_name               = "encore"
  environment                = "production"
  vpc_id                     = "vpc-00000000"
  private_subnet_ids         = ["subnet-00000001", "subnet-00000002"]
  demo_subnet_ids            = ["subnet-00000003", "subnet-00000004"]
  app_security_group_id      = "sg-00000001"
  postgres_security_group_id = "sg-00000002"
  kms_key_arn                = "arn:aws:kms:ap-southeast-2:000000000000:key/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
  efs_file_system_id         = "fs-00000000"
  efs_file_system_arn        = "arn:aws:elasticfilesystem:ap-southeast-2:000000000000:file-system/fs-00000000"
  efs_access_point_id        = "fsap-00000000"
  efs_access_point_arn       = "arn:aws:elasticfilesystem:ap-southeast-2:000000000000:access-point/fsap-00000000"
  repository_url             = "000000000000.dkr.ecr.ap-southeast-2.amazonaws.com/encore-app"
  repository_arn             = "arn:aws:ecr:ap-southeast-2:000000000000:repository/encore-app"
  app_secrets_arn            = "arn:aws:secretsmanager:ap-southeast-2:000000000000:secret:encore-demo-r4-app-ABCDEF"
  db_secrets_arn             = "arn:aws:secretsmanager:ap-southeast-2:000000000000:secret:legacy-db-ABCDEF"
  demo_db_secret_arn         = "arn:aws:secretsmanager:ap-southeast-2:000000000000:secret:encore-demo-r4-db-ABCDEF"
  runtime_enabled            = true
  database_ready             = true
  app_release                = { digest = "sha256:8c5f14151785fe64da5160949a2496a0fd06cf10a3d9dac954693d4af442539b" }
}

run "private_baseline" {
  command = plan
  module { source = "./modules/ecs" }
  assert {
    condition     = length(aws_ecs_task_definition.reviewer) == 0 && length(aws_iam_role_policy.reviewer) == 0
    error_message = "The default must preserve R4 without creating a connector or launch grant."
  }
}

run "private_signin" {
  command = plan
  module { source = "./modules/ecs" }
  variables {
    reviewer_release = {
      app_digest = "sha256:53d9c5cb62c619ca3365afb92311ef2d8217cd1d218accd25805b705ece7076d"
    }
  }
  assert {
    condition = (
      length(jsondecode(aws_ecs_task_definition.reviewer[0].container_definitions)) == 1 &&
      length(aws_iam_role_policy.reviewer) == 0 &&
      jsondecode(aws_ecs_task_definition.reviewer[0].container_definitions)[0].image == "${var.repository_url}@${var.reviewer_release.app_digest}" &&
      jsondecode(aws_ecs_task_definition.reviewer[0].container_definitions)[0].secrets == jsondecode(aws_ecs_task_definition.app[0].container_definitions)[0].secrets
    )
    error_message = "Private sign-in verification requires only the new application image."
  }
}

run "protected_reviewer" {
  command = plan
  module { source = "./modules/ecs" }
  variables {
    reviewer_release = {
      app_digest       = "sha256:53d9c5cb62c619ca3365afb92311ef2d8217cd1d218accd25805b705ece7076d"
      connector_digest = "sha256:09f0a28eec4ec507907c7e4dd49a026ca0ea9d6d4e3526cd413f71ad6b8e75a2"
      oauth_arn        = "arn:aws:secretsmanager:ap-southeast-2:000000000000:secret:encore-production-app-secrets-ABCDEF"
      tunnel_arn       = "arn:aws:secretsmanager:ap-southeast-2:000000000000:secret:encore-demo-tunnel-ABCDEF"
    }
  }
  assert {
    condition = (
      aws_ecs_task_definition.reviewer[0].cpu == "256" && aws_ecs_task_definition.reviewer[0].memory == "512" &&
      [for c in jsondecode(aws_ecs_task_definition.reviewer[0].container_definitions) : c.name] == ["app", "cloudflared"] &&
      alltrue([for c in jsondecode(aws_ecs_task_definition.reviewer[0].container_definitions) :
        c.essential && c.readonlyRootFilesystem && !can(c.portMappings) &&
        c.linuxParameters.capabilities.drop[0] == "ALL" && length(c.linuxParameters.capabilities.add) == 0
      ])
    )
    error_message = "Keep both non-public, read-only containers in the original small app task."
  }
  assert {
    condition = alltrue([for c in jsondecode(aws_ecs_task_definition.reviewer[0].container_definitions) : (
      c.name == "app" && c.user == "node" && c.image == "${var.repository_url}@${var.reviewer_release.app_digest}" &&
      alltrue([for field, value in {
        HOST                    = "127.0.0.1", SPOTIFY_REDIRECT_URI = "https://dancewithencore.com/api/auth/spotify/callback",
        METABRAINZ_REDIRECT_URI = "https://dancewithencore.com/api/auth/musicbrainz/callback",
        ENCORE_DJ_DISCOVERY     = "1", ENCORE_LISTEN_SHARING = "0"
      } : lookup({ for e in c.environment : e.name => e.value }, field, "") == value]) &&
      length(c.secrets) == 9 && alltrue([for field in ["SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET", "METABRAINZ_CLIENT_ID", "METABRAINZ_CLIENT_SECRET", "OPENROUTER_API_KEY", "OPENROUTER_MODEL"] :
        lookup({ for s in c.secrets : s.name => s.valueFrom }, field, "") == "${var.reviewer_release.oauth_arn}:${field}:AWSCURRENT:"
      ])
    ) if c.name == "app"])
    error_message = "Only the sign-in image receives the six provider fields and the canonical callbacks."
  }
  assert {
    condition = alltrue([for c in jsondecode(aws_ecs_task_definition.reviewer[0].container_definitions) : (
      c.name == "cloudflared" && c.user == "65532:65532" && c.image == "${var.repository_url}@${var.reviewer_release.connector_digest}" &&
      join(" ", c.command) == "tunnel --no-autoupdate --protocol http2 run" &&
      one(c.dependsOn).containerName == "app" && one(c.dependsOn).condition == "HEALTHY" &&
      one(c.secrets).name == "TUNNEL_TOKEN" && one(c.secrets).valueFrom == "${var.reviewer_release.tunnel_arn}:TUNNEL_TOKEN:AWSCURRENT:"
    ) if c.name != "app"])
    error_message = "The dedicated connector receives only its token after application readiness."
  }
  assert {
    condition = alltrue([for c in jsondecode(aws_ecs_task_definition.reviewer[0].container_definitions) : (
      try(one(c.environment).name, "") == "TUNNEL_METRICS" &&
      try(one(c.environment).value, "") == "127.0.0.1:20241" &&
      join(" ", c.healthCheck.command) == "CMD /usr/local/bin/cloudflared tunnel --metrics 127.0.0.1:20241 ready"
    ) if c.name == "cloudflared"])
    error_message = "The connector must set an explicit loopback metrics address matching the readiness probe."
  }
  assert {
    condition = (
      length(aws_iam_role_policy.reviewer) == 1 &&
      aws_iam_role_policy.reviewer[0].role == aws_iam_role.execution["app"].name &&
      aws_ecs_task_definition.reviewer[0].task_role_arn == null &&
      one(jsondecode(aws_iam_role_policy.reviewer[0].policy).Statement).Condition.StringEquals["secretsmanager:VersionStage"] == "AWSCURRENT" &&
      one(jsondecode(aws_iam_role_policy.reviewer[0].policy).Statement).Action == "secretsmanager:GetSecretValue" &&
      toset(one(jsondecode(aws_iam_role_policy.reviewer[0].policy).Statement).Resource) == toset([var.reviewer_release.oauth_arn, var.reviewer_release.tunnel_arn])
    )
    error_message = "Only the launch role may read the two approved current secrets."
  }
}

run "retain_rollback_and_running_reviewer_revisions" {
  command = plan
  module { source = "./modules/ecs" }

  variables {
    reviewer_release = {
      app_digest        = "sha256:53d9c5cb62c619ca3365afb92311ef2d8217cd1d218accd25805b705ece7076d"
      active_app_digest = "sha256:504f2e6f14fc7dfae65c9653bbf0da5d0988a629ce91445b8db99af8314b974c"
      connector_digest  = "sha256:09f0a28eec4ec507907c7e4dd49a026ca0ea9d6d4e3526cd413f71ad6b8e75a2"
      oauth_arn         = "arn:aws:secretsmanager:ap-southeast-2:000000000000:secret:encore-production-app-secrets-ABCDEF"
      tunnel_arn        = "arn:aws:secretsmanager:ap-southeast-2:000000000000:secret:encore-demo-tunnel-ABCDEF"
    }
  }

  assert {
    condition = [
      for task in aws_ecs_task_definition.reviewer : [
        for container in jsondecode(task.container_definitions) : container.image
      ]
      ] == [
      ["${var.repository_url}@${var.reviewer_release.app_digest}", "${var.repository_url}@${var.reviewer_release.connector_digest}"],
      ["${var.repository_url}@sha256:504f2e6f14fc7dfae65c9653bbf0da5d0988a629ce91445b8db99af8314b974c", "${var.repository_url}@${var.reviewer_release.connector_digest}"],
    ]
    error_message = "Keep the rollback task at reviewer[0] and model the exact running image separately at reviewer[1]."
  }
}

run "reject_running_image_without_reviewed_gate" {
  command = plan
  module { source = "./modules/ecs" }

  variables {
    reviewer_release = {
      app_digest        = "sha256:53d9c5cb62c619ca3365afb92311ef2d8217cd1d218accd25805b705ece7076d"
      active_app_digest = "sha256:504f2e6f14fc7dfae65c9653bbf0da5d0988a629ce91445b8db99af8314b974c"
    }
  }

  expect_failures = [var.reviewer_release]
}

run "reject_private_build_at_edge" {
  command = plan
  module { source = "./modules/ecs" }
  variables {
    reviewer_release = { app_digest = "sha256:8c5f14151785fe64da5160949a2496a0fd06cf10a3d9dac954693d4af442539b" }
  }
  expect_failures = [var.reviewer_release]
}

run "reject_missing_credentials" {
  command = plan
  module { source = "./modules/ecs" }
  variables {
    reviewer_release = {
      app_digest       = "sha256:53d9c5cb62c619ca3365afb92311ef2d8217cd1d218accd25805b705ece7076d"
      connector_digest = "sha256:09f0a28eec4ec507907c7e4dd49a026ca0ea9d6d4e3526cd413f71ad6b8e75a2"
    }
  }
  expect_failures = [var.reviewer_release]
}

run "reject_other_secret" {
  command = plan
  module { source = "./modules/ecs" }
  variables {
    reviewer_release = {
      app_digest       = "sha256:53d9c5cb62c619ca3365afb92311ef2d8217cd1d218accd25805b705ece7076d"
      connector_digest = "sha256:09f0a28eec4ec507907c7e4dd49a026ca0ea9d6d4e3526cd413f71ad6b8e75a2"
      oauth_arn        = "arn:aws:secretsmanager:ap-southeast-2:000000000000:secret:legacy-app-ABCDEF"
      tunnel_arn       = "arn:aws:secretsmanager:ap-southeast-2:000000000000:secret:encore-demo-tunnel-ABCDEF"
    }
  }
  expect_failures = [var.reviewer_release]
}

run "reject_unsigned_tag" {
  command = plan
  module { source = "./modules/ecs" }
  variables {
    reviewer_release = {
      app_digest       = "sha256:53d9c5cb62c619ca3365afb92311ef2d8217cd1d218accd25805b705ece7076d"
      connector_digest = "latest"
      oauth_arn        = "arn:aws:secretsmanager:ap-southeast-2:000000000000:secret:encore-production-app-secrets-ABCDEF"
      tunnel_arn       = "arn:aws:secretsmanager:ap-southeast-2:000000000000:secret:encore-demo-tunnel-ABCDEF"
    }
  }
  expect_failures = [var.reviewer_release]
}

run "reject_unverified_connector" {
  command = plan
  module { source = "./modules/ecs" }
  variables {
    reviewer_release = {
      app_digest       = "sha256:53d9c5cb62c619ca3365afb92311ef2d8217cd1d218accd25805b705ece7076d"
      connector_digest = "sha256:1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef"
      oauth_arn        = "arn:aws:secretsmanager:ap-southeast-2:000000000000:secret:encore-production-app-secrets-ABCDEF"
      tunnel_arn       = "arn:aws:secretsmanager:ap-southeast-2:000000000000:secret:encore-demo-tunnel-ABCDEF"
    }
  }
  expect_failures = [var.reviewer_release]
}
