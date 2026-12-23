# Preserve the existing signing profile tags without adding stack-wide defaults.
provider "aws" {
  alias  = "metadata"
  region = var.aws_region
}

resource "aws_signer_signing_profile" "release" {
  provider    = aws.metadata
  name        = "encore_r3"
  platform_id = "Notation-OCI-SHA384-ECDSA"

  signature_validity_period {
    type  = "MONTHS"
    value = 135
  }

  tags = { Project = "Encore" }

  lifecycle {
    prevent_destroy = true
  }
}
