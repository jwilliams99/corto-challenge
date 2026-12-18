# Infrastructure

Infrastructure as code is planned for Phase 6 (`docs/ai-planning/encore_phase_6_aws_terraform.md`). The local Docker build and Compose file at the repository root are the local run path.

Persistence uses PostgreSQL in a container rather than Amazon RDS. Locally it is the `postgres` Compose service with the `postgres-data` volume. In Phase 6, Amazon ECS Fargate hosts the unified application container (serving both static UI and Node API on port 3000) alongside PostgreSQL backed by an Amazon EFS persistent volume; the mechanism, backups, retention, and Terraform modules (`vpc`, `ecs`, `alb`, `efs`, `iam`, `secrets`) are built in Phase 6.
