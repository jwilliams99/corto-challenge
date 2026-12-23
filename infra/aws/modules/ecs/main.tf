resource "aws_ecs_cluster" "main" {
  name = "${var.project_name}-${var.environment}-cluster"

  setting {
    name  = "containerInsights"
    value = "enabled"
  }

  tags = {
    Name = "${var.project_name}-${var.environment}-cluster"
  }
}

# KMS-encrypted CloudWatch log groups with 30-day retention
resource "aws_cloudwatch_log_group" "app" {
  count             = local.app_enabled ? 1 : 0
  name              = "/ecs/${var.project_name}-${var.environment}-app"
  retention_in_days = 30
  kms_key_id        = var.kms_key_arn

  tags = {
    Name = "${var.project_name}-${var.environment}-app-logs"
  }
}

resource "aws_cloudwatch_log_group" "postgres" {
  count             = var.runtime_enabled ? 1 : 0
  name              = "/ecs/${var.project_name}-${var.environment}-postgres"
  retention_in_days = 30
  kms_key_id        = var.kms_key_arn

  tags = {
    Name = "${var.project_name}-${var.environment}-postgres-logs"
  }
}

# Fargate Task Definition for Encore unified UI/API container
resource "aws_ecs_task_definition" "app" {
  count  = local.app_enabled ? 1 : 0
  family = "${var.project_name}-${var.environment}-app"
  runtime_platform {
    cpu_architecture        = "ARM64"
    operating_system_family = "LINUX"
  }
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = "256"
  memory                   = "512"
  execution_role_arn       = aws_iam_role.execution["app"].arn


  container_definitions = jsonencode([
    {
      name      = "app"
      image     = "${var.repository_url}@${var.app_release.digest}"
      essential = true

      readonlyRootFilesystem = true
      user                   = "node"

      command = ["node", "--import", "data:text/javascript;base64,${filebase64("${path.module}/app-start.mjs")}", "api/src/server.ts"]

      environment = [
        { name = "NODE_ENV", value = "production" },
        { name = "HOST", value = "127.0.0.1" },
        { name = "PORT", value = "3000" },
        { name = "POSTGRES_HOST", value = local.db_host },
        { name = "PGSSLMODE", value = "verify-full" },
        { name = "ENCORE_LISTEN_SHARING", value = "0" },
        { name = "ENCORE_DJ_DISCOVERY", value = "0" },
        { name = "POSTGRES_PORT", value = "5432" },
        { name = "POSTGRES_DB", value = "encore" },
        { name = "POSTGRES_USER", value = "encore" }
      ]

      secrets = [for field in ["ENCORE_TOKEN_KEY", "POSTGRES_PASSWORD", "TLS_CA_PEM"] : {
        name      = field
        valueFrom = "${var.app_secrets_arn}:${field}::"
      }]

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = aws_cloudwatch_log_group.app[0].name
          "awslogs-region"        = "ap-southeast-2"
          "awslogs-stream-prefix" = "app"
        }
      }

      healthCheck = {
        command     = ["CMD", "node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
        interval    = 15
        timeout     = 5
        retries     = 3
        startPeriod = 240
      }

      linuxParameters = {
        capabilities = {
          # ECS returns an empty add list. Match it to avoid task replacement.
          add  = []
          drop = ["ALL"]
        }
      }
    }
  ])

  tags = {
    Name = "${var.project_name}-${var.environment}-app-task"
  }
}

# Fargate Task Definition for PostgreSQL container mounting EFS persistent volume
resource "aws_ecs_task_definition" "postgres" {
  count  = var.runtime_enabled ? 1 : 0
  family = "${var.project_name}-${var.environment}-postgres"
  runtime_platform {
    cpu_architecture        = "ARM64"
    operating_system_family = "LINUX"
  }
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = "512"
  memory                   = "1024"
  execution_role_arn       = aws_iam_role.execution["postgres"].arn
  task_role_arn            = aws_iam_role.writer[0].arn

  container_definitions = jsonencode([
    {
      name = "postgres"
      user = "70:70"
      healthCheck = {
        command     = ["CMD", "pg_isready", "-h", "127.0.0.1", "-U", "encore", "-d", "encore"]
        interval    = 15
        timeout     = 5
        retries     = 5
        startPeriod = 60
      }
      image     = "docker.io/library/postgres@sha256:9124959a4a853dcfc415b43f7f57ba1b40cb44358498014d61bcc5dfc44e0767"
      essential = true

      portMappings = [
        {
          containerPort = 5432
          hostPort      = 5432
          protocol      = "tcp"
        }
      ]

      environment = [
        { name = "POSTGRES_DB", value = "encore" },
        { name = "POSTGRES_USER", value = "encore" }
      ]

      secrets = [
        {
          name      = "POSTGRES_PASSWORD"
          valueFrom = "${var.db_secrets_arn}:POSTGRES_PASSWORD::"
        }
      ]

      mountPoints = [
        {
          sourceVolume  = "postgres-data"
          containerPath = "/var/lib/postgresql/data"
          readOnly      = false
        }
      ]

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = aws_cloudwatch_log_group.postgres[0].name
          "awslogs-region"        = "ap-southeast-2"
          "awslogs-stream-prefix" = "postgres"
        }
      }
    }
  ])

  volume {
    name = "postgres-data"

    efs_volume_configuration {
      file_system_id     = var.efs_file_system_id
      transit_encryption = "ENABLED"
      authorization_config {
        access_point_id = var.efs_access_point_id
        iam             = "ENABLED"
      }
    }
  }

  tags = {
    Name = "${var.project_name}-${var.environment}-postgres-task"
  }
}

# R3 stays dormant. The demo launches a separate isolated task definition.
resource "aws_ecs_task_definition" "demo_postgres" {
  count  = var.runtime_enabled ? 1 : 0
  family = "${var.project_name}-${var.environment}-postgres-demo"
  runtime_platform {
    cpu_architecture        = "ARM64"
    operating_system_family = "LINUX"
  }
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = "256"
  memory                   = "512"
  execution_role_arn       = aws_iam_role.execution["postgres"].arn
  task_role_arn            = aws_iam_role.writer[0].arn

  container_definitions = jsonencode([
    {
      name = "postgres"
      user = "70:70"
      healthCheck = {
        command     = ["CMD-SHELL", "PGPASSWORD=\"$APP_PASSWORD\" PGSSLMODE=require psql -X -w -h 127.0.0.1 -U encore -d encore -c '\\conninfo' >/dev/null"]
        interval    = 15
        timeout     = 5
        retries     = 5
        startPeriod = 180
      }
      image      = "${var.repository_url}@${local.demo_postgres_digest}"
      essential  = true
      entryPoint = ["/bin/sh", "-ec"]
      command    = [file("${path.module}/postgres-start.sh")]
      environment = [
        { name = "PGDATA", value = "/var/lib/postgresql/data/demo-r4" }
      ]
      secrets = [for field in ["POSTGRES_PASSWORD", "APP_PASSWORD", "TLS_CERT_PEM", "TLS_KEY_PEM"] : {
        name      = field
        valueFrom = "${var.demo_db_secret_arn}:${field}::"
      }]

      mountPoints = [
        {
          sourceVolume  = "postgres-data"
          containerPath = "/var/lib/postgresql/data"
          readOnly      = false
        }
      ]

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = aws_cloudwatch_log_group.postgres[0].name
          "awslogs-region"        = "ap-southeast-2"
          "awslogs-stream-prefix" = "postgres"
        }
      }
    }
  ])

  volume {
    name = "postgres-data"

    efs_volume_configuration {
      file_system_id     = var.efs_file_system_id
      transit_encryption = "ENABLED"
      authorization_config {
        access_point_id = var.efs_access_point_id
        iam             = "ENABLED"
      }
    }
  }

  tags = {
    Name = "${var.project_name}-${var.environment}-postgres-task"
  }
}
