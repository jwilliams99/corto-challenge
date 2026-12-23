mock_provider "aws" {}

variables {
  project_name    = "encore"
  environment     = "production"
  vpc_id          = "vpc-00000000"
  runtime_enabled = false
}

run "default_private" {
  command = plan
  module { source = "./modules/security_groups" }
  assert {
    condition     = alltrue([for r in aws_security_group.app.egress : contains([443, 5432], r.to_port)])
    error_message = "No connector egress on the private app."
  }
}

run "only_global_http2_destinations" {
  command = plan
  module { source = "./modules/security_groups" }
  variables { reviewer_tunnel = true }
  assert {
    condition = (
      length(aws_security_group.app.egress) == 3 &&
      toset(flatten([for r in aws_security_group.app.egress : r.cidr_blocks if r.protocol == "tcp" && r.from_port == 7844 && r.to_port == 7844])) ==
      toset(concat(
        [for octet in [7, 27, 37, 47, 57, 67, 77, 107, 167, 227] : "198.41.192.${octet}/32"],
        [for octet in [13, 23, 33, 43, 53, 63, 73, 113, 193, 233] : "198.41.200.${octet}/32"]
      ))
    )
    error_message = "Allow only the 20 published global endpoints on TCP 7844."
  }
}
