terraform {
  # Supply the approved bucket and lock table at authorised initialisation only.
  backend "s3" {
    key     = "production/cloudflare-marketing.tfstate"
    region  = "ap-southeast-2"
    encrypt = true
  }
}
