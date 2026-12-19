resource "aws_lb" "main" {
  name               = "${var.project_name}-${var.environment}-alb"
  internal           = false
  load_balancer_type = "application"
  security_groups    = [var.alb_security_group_id]
  subnets            = var.public_subnet_ids

  drop_invalid_header_fields = true
  enable_deletion_protection = false

  tags = {
    Name = "${var.project_name}-${var.environment}-alb"
  }
}

resource "aws_lb_target_group" "app" {
  name        = "${var.project_name}-${var.environment}-app-tg"
  port        = 3000
  protocol    = "HTTP"
  vpc_id      = var.vpc_id
  target_type = "ip"

  health_check {
    enabled             = true
    path                = "/api/health"
    port                = "3000"
    protocol            = "HTTP"
    healthy_threshold   = 2
    unhealthy_threshold = 3
    timeout             = 5
    interval            = 15
    matcher             = "200"
  }

  tags = {
    Name = "${var.project_name}-${var.environment}-app-tg"
  }
}

# HTTP Listener on port 80: Redirects to HTTPS port 443 when SSL certificate is configured
resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.main.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type             = var.certificate_arn != "" ? "redirect" : (var.origin_secret_header != "" ? "fixed-response" : "forward")
    target_group_arn = var.certificate_arn == "" && var.origin_secret_header == "" ? aws_lb_target_group.app.arn : null

    dynamic "redirect" {
      for_each = var.certificate_arn != "" ? [1] : []
      content {
        port        = "443"
        protocol    = "HTTPS"
        status_code = "HTTP_301"
      }
    }

    dynamic "fixed_response" {
      for_each = var.certificate_arn == "" && var.origin_secret_header != "" ? [1] : []
      content {
        content_type = "text/plain"
        message_body = "403 Forbidden: Invalid Origin Secret"
        status_code  = "403"
      }
    }
  }
}

# HTTPS Listener on port 443: Modern TLS 1.3 termination with ACM certificate
# Enforces origin secret header validation when configured (fail-closed 403 on mismatch)
resource "aws_lb_listener" "https" {
  count             = var.certificate_arn != "" ? 1 : 0
  load_balancer_arn = aws_lb.main.arn
  port              = 443
  protocol          = "HTTPS"
  ssl_policy        = "ELBSecurityPolicy-TLS13-1-2-2021-06"
  certificate_arn   = var.certificate_arn

  default_action {
    type             = var.origin_secret_header != "" ? "fixed-response" : "forward"
    target_group_arn = var.origin_secret_header == "" ? aws_lb_target_group.app.arn : null

    dynamic "fixed_response" {
      for_each = var.origin_secret_header != "" ? [1] : []
      content {
        content_type = "text/plain"
        message_body = "403 Forbidden: Invalid Origin Secret"
        status_code  = "403"
      }
    }
  }
}

# Listener rule allowing traffic on HTTPS port 443 only when valid X-Encore-Origin-Secret header is present
resource "aws_lb_listener_rule" "allow_valid_origin_https" {
  count        = var.certificate_arn != "" && var.origin_secret_header != "" ? 1 : 0
  listener_arn = aws_lb_listener.https[0].arn
  priority     = 10

  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.app.arn
  }

  condition {
    http_header {
      http_header_name = "X-Encore-Origin-Secret"
      values           = [var.origin_secret_header]
    }
  }
}

# Fallback listener rule allowing traffic on HTTP port 80 when certificate is not present
resource "aws_lb_listener_rule" "allow_valid_origin_http" {
  count        = var.certificate_arn == "" && var.origin_secret_header != "" ? 1 : 0
  listener_arn = aws_lb_listener.http.arn
  priority     = 10

  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.app.arn
  }

  condition {
    http_header {
      http_header_name = "X-Encore-Origin-Secret"
      values           = [var.origin_secret_header]
    }
  }
}
