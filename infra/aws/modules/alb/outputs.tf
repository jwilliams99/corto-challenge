output "alb_id" {
  value       = aws_lb.main.id
  description = "Application Load Balancer ID"
}

output "alb_arn" {
  value       = aws_lb.main.arn
  description = "Application Load Balancer ARN"
}

output "alb_dns_name" {
  value       = aws_lb.main.dns_name
  description = "DNS name of the Application Load Balancer"
}

output "target_group_arn" {
  value       = aws_lb_target_group.app.arn
  description = "ARN of the ECS Application target group"
}
