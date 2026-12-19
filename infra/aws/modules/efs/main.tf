# Amazon EFS File System for PostgreSQL with KMS encryption at rest
resource "aws_efs_file_system" "postgres" {
  creation_token   = "${var.project_name}-${var.environment}-postgres-efs"
  encrypted        = true
  kms_key_id       = var.kms_key_arn
  performance_mode = "generalPurpose"
  throughput_mode  = "bursting"

  tags = {
    Name = "${var.project_name}-${var.environment}-postgres-efs"
  }
}

# Automated AWS Backup policy for EFS
resource "aws_efs_backup_policy" "postgres" {
  file_system_id = aws_efs_file_system.postgres.id

  backup_policy {
    status = "ENABLED"
  }
}

# Mount targets across all private subnets
resource "aws_efs_mount_target" "postgres" {
  count           = length(var.private_subnet_ids)
  file_system_id  = aws_efs_file_system.postgres.id
  subnet_id       = var.private_subnet_ids[count.index]
  security_groups = [var.efs_security_group_id]
}

# POSIX Access Point for PostgreSQL container (PostgreSQL in Alpine uses UID/GID 70)
resource "aws_efs_access_point" "postgres" {
  file_system_id = aws_efs_file_system.postgres.id

  posix_user {
    uid = 70
    gid = 70
  }

  root_directory {
    path = "/postgres"
    creation_info {
      owner_uid   = 70
      owner_gid   = 70
      permissions = "0700"
    }
  }

  tags = {
    Name = "${var.project_name}-${var.environment}-postgres-ap"
  }
}
