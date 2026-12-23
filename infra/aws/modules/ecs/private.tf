locals {
  demo_postgres_digest = "sha256:992a244c52a018218929d547dd39a436130b0a1ca56548d568a21d6b63611bc7"
  prefix               = "${var.project_name}-${var.environment}"
  namespace            = "${local.prefix}.internal"
  db_host              = "postgres.${local.namespace}"
  app_enabled          = var.runtime_enabled && var.database_ready && var.app_release != null
  workloads            = toset(var.runtime_enabled ? (local.app_enabled ? ["postgres", "app"] : ["postgres"]) : [])
  replicas             = { postgres = var.database_ready ? 1 : 0, app = local.app_enabled ? 1 : 0 }
  database_task_arn    = var.database_ready ? one(aws_ecs_task_definition.demo_postgres[*].arn) : one(aws_ecs_task_definition.postgres[*].arn)
  app_task_arn         = local.reviewer_enabled ? aws_ecs_task_definition.reviewer[length(local.reviewer_app_digests) - 1].arn : one(aws_ecs_task_definition.app[*].arn)
}

resource "aws_service_discovery_private_dns_namespace" "private" {
  count = var.runtime_enabled ? 1 : 0
  name  = local.namespace
  vpc   = var.vpc_id
}

resource "aws_service_discovery_service" "postgres" {
  count = var.runtime_enabled ? 1 : 0
  name  = "postgres"
  dns_config {
    namespace_id = aws_service_discovery_private_dns_namespace.private[0].id
    dns_records {
      ttl  = 10
      type = "A"
    }
    routing_policy = "MULTIVALUE"
  }
  health_check_custom_config { failure_threshold = 1 }
}

resource "aws_ecs_service" "private" {
  for_each                           = local.workloads
  name                               = "${local.prefix}-${each.key}"
  cluster                            = aws_ecs_cluster.main.id
  task_definition                    = each.key == "postgres" ? local.database_task_arn : local.app_task_arn
  launch_type                        = "FARGATE"
  platform_version                   = "1.4.0"
  desired_count                      = local.replicas[each.key]
  deployment_minimum_healthy_percent = 0
  deployment_maximum_percent         = 100
  wait_for_steady_state              = true
  deployment_circuit_breaker {
    enable   = true
    rollback = false
  }
  network_configuration {
    subnets          = var.database_ready ? var.demo_subnet_ids : var.private_subnet_ids
    assign_public_ip = var.database_ready
    security_groups  = [each.key == "postgres" ? var.postgres_security_group_id : var.app_security_group_id]
  }
  dynamic "service_registries" {
    for_each = each.key == "postgres" ? aws_service_discovery_service.postgres : []
    content { registry_arn = service_registries.value.arn }
  }
  depends_on = [aws_iam_role_policy.execution, aws_iam_role_policy.writer, aws_efs_file_system_policy.writer]
}
