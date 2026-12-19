output "log_group_arn" {
  value       = aws_cloudwatch_log_group.vpc_flow_logs.arn
  description = "ARN of the CloudWatch Log Group for VPC Flow Logs"
}
