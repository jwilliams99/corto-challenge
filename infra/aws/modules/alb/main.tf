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

# HTTP Listener on port 80: Always redirects to HTTPS port 443
resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.main.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type = "redirect"

    redirect {
      port        = "443"
      protocol    = "HTTPS"
      status_code = "HTTP_301"
    }
  }
}

# Standard HTTP Listener fallback forwarding to app target group (when SSL is terminated at Cloudflare edge)
resource "aws_lb_listener" "forward" {
  load_balancer_arn = aws_lb.main.arn
  port              = 8080
  protocol          = "HTTP"

  # Fail-closed default action: if origin secret header is missing/mismatched, return 403 Forbidden
  default_action {
    type = "fixed-response"

    fixed_response {
      content_type = "text/plain"
      message_body = "403 Forbidden: Invalid Origin Secret"
      status_code  = "403"
    }
  }
}

# Listener rule allowing traffic only when valid X-Encore-Origin-Secret header is present
resource "aws_lb_listener_rule" "allow_valid_origin" {
  count        = var.origin_secret_header != "" ? 1 : 0
  listener_arn = aws_lb_listener.forward.arn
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
