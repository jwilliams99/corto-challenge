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
  name              = "/ecs/${var.project_name}-${var.environment}-app"
  retention_in_days = 30
  kms_key_id        = var.kms_key_arn

  tags = {
    Name = "${var.project_name}-${var.environment}-app-logs"
  }
}

resource "aws_cloudwatch_log_group" "postgres" {
  name              = "/ecs/${var.project_name}-${var.environment}-postgres"
  retention_in_days = 30
  kms_key_id        = var.kms_key_arn

  tags = {
    Name = "${var.project_name}-${var.environment}-postgres-logs"
  }
}

# Fargate Task Definition for Encore unified UI/API container
resource "aws_ecs_task_definition" "app" {
  family                   = "${var.project_name}-${var.environment}-app"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = "512"
  memory                   = "1024"
  execution_role_arn       = var.ecs_execution_role_arn
  task_role_arn            = var.ecs_task_role_arn

  container_definitions = jsonencode([
    {
      name      = "app"
      image     = var.app_image
      essential = true

      readonlyRootFilesystem = true
      user                   = "node"

      portMappings = [
        {
          containerPort = 3000
          hostPort      = 3000
          protocol      = "tcp"
        }
      ]

      environment = [
        { name = "NODE_ENV", value = "production" },
        { name = "HOST", value = "0.0.0.0" },
        { name = "PORT", value = "3000" },
        { name = "POSTGRES_HOST", value = "127.0.0.1" },
        { name = "POSTGRES_PORT", value = "5432" },
        { name = "POSTGRES_DB", value = "encore" },
        { name = "POSTGRES_USER", value = "encore" }
      ]

      # Level 2 Secrets Injection: ECS agent injects values from Secrets Manager into process.env at task boot
      secrets = [
        {
          name      = "ENCORE_TOKEN_KEY"
          valueFrom = "${var.app_secrets_arn}:ENCORE_TOKEN_KEY::"
        },
        {
          name      = "POSTGRES_PASSWORD"
          valueFrom = "${var.db_secrets_arn}:POSTGRES_PASSWORD::"
        },
        {
          name      = "SPOTIFY_CLIENT_ID"
          valueFrom = "${var.app_secrets_arn}:SPOTIFY_CLIENT_ID::"
        },
        {
          name      = "SPOTIFY_CLIENT_SECRET"
          valueFrom = "${var.app_secrets_arn}:SPOTIFY_CLIENT_SECRET::"
        },
        {
          name      = "OPENROUTER_API_KEY"
          valueFrom = "${var.app_secrets_arn}:OPENROUTER_API_KEY::"
        },
        {
          name      = "METABRAINZ_CLIENT_SECRET"
          valueFrom = "${var.app_secrets_arn}:METABRAINZ_CLIENT_SECRET::"
        }
      ]

      mountPoints = [
        {
          sourceVolume  = "tmpfs"
          containerPath = "/tmp"
          readOnly      = false
        }
      ]

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = aws_cloudwatch_log_group.app.name
          "awslogs-region"        = "ap-southeast-2"
          "awslogs-stream-prefix" = "app"
        }
      }

      healthCheck = {
        command     = ["CMD", "node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
        interval    = 15
        timeout     = 5
        retries     = 3
        startPeriod = 20
      }

      linuxParameters = {
        capabilities = {
          drop = ["ALL"]
        }
      }
    },
    {
      name                   = "cloudflared"
      image                  = "cloudflare/cloudflared:latest"
      essential              = true
      user                   = "nonroot"
      readonlyRootFilesystem = true
      command                = ["tunnel", "--no-autoupdate", "run"]

      linuxParameters = {
        capabilities = {
          drop = ["ALL"]
        }
      }

      environment = [
        { name = "TUNNEL_METRICS", value = "0.0.0.0:2000" }
      ]

      secrets = [
        {
          name      = "TUNNEL_TOKEN"
          valueFrom = "${var.app_secrets_arn}:CLOUDFLARE_TUNNEL_TOKEN::"
        }
      ]

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = aws_cloudwatch_log_group.app.name
          "awslogs-region"        = "ap-southeast-2"
          "awslogs-stream-prefix" = "cloudflared"
        }
      }
    }
  ])

  volume {
    name = "tmpfs"
  }

  tags = {
    Name = "${var.project_name}-${var.environment}-app-task"
  }
}

# Fargate Task Definition for PostgreSQL container mounting EFS persistent volume
resource "aws_ecs_task_definition" "postgres" {
  family                   = "${var.project_name}-${var.environment}-postgres"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = "512"
  memory                   = "1024"
  execution_role_arn       = var.ecs_execution_role_arn
  task_role_arn            = var.ecs_task_role_arn

  container_definitions = jsonencode([
    {
      name      = "postgres"
      image     = "postgres:17-alpine"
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
          "awslogs-group"         = aws_cloudwatch_log_group.postgres.name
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
