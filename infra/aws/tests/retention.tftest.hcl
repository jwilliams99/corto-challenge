# Offline module planning only; no production backend or AWS credentials.
mock_provider "aws" {}

run "preserve_tagged_releases" {
  command = plan
  module { source = "./modules/ecr" }

  variables {
    project_name = "encore"
    environment  = "production"
    kms_key_arn  = "arn:aws:kms:ap-southeast-2:000000000000:key/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
  }

  assert {
    condition = (
      aws_ecr_repository.app.image_tag_mutability == "IMMUTABLE" &&
      aws_ecr_repository.app.image_scanning_configuration[0].scan_on_push &&
      aws_ecr_repository.app.encryption_configuration[0].encryption_type == "KMS" &&
      jsondecode(aws_ecr_lifecycle_policy.app.policy).rules == [{
        rulePriority = 1
        description  = "Expire unused untagged images after 30 days; retain tagged releases"
        selection = {
          tagStatus   = "untagged"
          countType   = "sinceImagePushed"
          countUnit   = "days"
          countNumber = 30
        }
        action = { type = "expire" }
      }]
    )
    error_message = "Retain tagged releases, expire untagged images after 30 days, and preserve scanning and KMS encryption."
  }
}
