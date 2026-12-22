# ALB Security Group: Inbound HTTP (80) & HTTPS (443) strictly from Cloudflare Edge CIDRs
resource "aws_security_group" "alb" {
  count       = var.runtime_enabled ? 1 : 0
  name        = "${var.project_name}-${var.environment}-alb-sg"
  description = "Security group for Application Load Balancer restricted to Cloudflare edge"
  vpc_id      = var.vpc_id

  ingress {
    description = "Inbound HTTP from Cloudflare edge"
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = var.alb_ingress_cidr_blocks
  }

  ingress {
    description = "Inbound HTTPS from Cloudflare edge"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = var.alb_ingress_cidr_blocks
  }

  egress {
    description = "Outbound to all"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name = "${var.project_name}-${var.environment}-alb-sg"
  }
}

# ECS Application Security Group: Inbound port 3000 only from ALB SG
resource "aws_security_group" "app" {
  name        = "${var.project_name}-${var.environment}-app-sg"
  description = "Security group for ECS Fargate application service"
  vpc_id      = var.vpc_id

  dynamic "ingress" {
    for_each = aws_security_group.alb
    content {
      description     = "Inbound from ALB on application port"
      from_port       = var.app_port
      to_port         = var.app_port
      protocol        = "tcp"
      security_groups = [ingress.value.id]
    }
  }

  # HTTP/2 only. Global region1 and region2 destinations from
  # https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/tunnel-with-firewall/
  dynamic "egress" {
    for_each = var.reviewer_tunnel ? [true] : []
    content {
      description = "Cloudflare Tunnel HTTP2"
      protocol    = "tcp"
      from_port   = 7844
      to_port     = 7844
      cidr_blocks = concat(
        [for octet in [7, 27, 37, 47, 57, 67, 77, 107, 167, 227] : "198.41.192.${octet}/32"],
        [for octet in [13, 23, 33, 43, 53, 63, 73, 113, 193, 233] : "198.41.200.${octet}/32"]
      )
    }
  }

  egress {
    description = "Outbound HTTPS (Spotify API, OpenRouter, MusicBrainz, AWS APIs, Cloudflare)"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    description = "Outbound to PostgreSQL container within VPC"
    from_port   = 5432
    to_port     = 5432
    protocol    = "tcp"
    cidr_blocks = [var.vpc_cidr]
  }

  tags = {
    Name = "${var.project_name}-${var.environment}-app-sg"
  }
}

# PostgreSQL Container Security Group: Inbound port 5432 only from ECS app SG
resource "aws_security_group" "postgres" {
  name        = "${var.project_name}-${var.environment}-postgres-sg"
  description = "Security group for PostgreSQL container on ECS"
  vpc_id      = var.vpc_id

  ingress {
    description     = "PostgreSQL port from application security group"
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [aws_security_group.app.id]
  }

  egress {
    description = "Image pulls, secret injection and logging"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    description = "Outbound NFS strictly to EFS mount targets within VPC"
    from_port   = 2049
    to_port     = 2049
    protocol    = "tcp"
    cidr_blocks = [var.vpc_cidr]
  }

  tags = {
    Name = "${var.project_name}-${var.environment}-postgres-sg"
  }
}

# EFS Mount Targets Security Group: Inbound NFS (2049) from PostgreSQL container SG
resource "aws_security_group" "efs" {
  name        = "${var.project_name}-${var.environment}-efs-sg"
  description = "Security group for EFS mount targets"
  vpc_id      = var.vpc_id

  ingress {
    description     = "NFS port from postgres container"
    from_port       = 2049
    to_port         = 2049
    protocol        = "tcp"
    security_groups = [aws_security_group.postgres.id]
  }

  egress {
    description = "Outbound"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name = "${var.project_name}-${var.environment}-efs-sg"
  }
}
