output "vpc_id" {
  value       = aws_vpc.main.id
  description = "ID of the VPC"
}

output "public_subnet_ids" {
  value       = aws_subnet.public[*].id
  description = "IDs of public subnets"
  depends_on  = [aws_route_table_association.public]
}

output "private_subnet_ids" {
  value       = aws_subnet.private[*].id
  description = "IDs of private subnets"
}

output "nat_gateway_ip" {
  value       = one(aws_eip.nat[*].public_ip)
  description = "Public IP of the NAT Gateway"
}
