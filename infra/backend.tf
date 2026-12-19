terraform {
  backend "s3" {
    bucket         = "encore-tf-state-716304369839"
    key            = "production/encore.tfstate"
    region         = "ap-southeast-2"
    dynamodb_table = "encore-tf-locks"
    encrypt        = true
  }
}
