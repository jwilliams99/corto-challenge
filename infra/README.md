# Infrastructure as Code (Terraform)

Encore's production infrastructure is split into two modular subdirectories sharing an S3 remote state backend in `ap-southeast-2` (Sydney):

```
infra/
├── aws/                        # Core AWS cloud infrastructure (VPC, ECS, Postgres, EFS, ALB)
│   ├── backend.tf              # S3 remote state key: production/encore.tfstate
│   ├── versions.tf             # Terraform >= 1.5, AWS provider ~> 5.0
│   ├── variables.tf            # Region, environment, CIDRs, AZs
│   ├── main.tf                 # Root module wiring
│   ├── outputs.tf              # Network and security group IDs
│   └── modules/
│       ├── vpc/                # Multi-AZ VPC, public/private subnets, IGW, NAT GW
│       └── security_groups/    # Least-privilege ALB, ECS App, Postgres, and EFS SGs
├── cloudflare/                 # Cloudflare Edge DNS & Zero Trust Access Gate
│   ├── backend.tf              # S3 remote state key: production/cloudflare.tfstate
│   ├── versions.tf             # Terraform >= 1.5, Cloudflare provider ~> 4.0
│   ├── variables.tf            # Zone ID, Account ID, Domain, Allowed emails
│   ├── main.tf                 # DNS CNAME proxy and Access Application / Policy
│   └── outputs.tf              # Access Application ID and domain
└── bootstrap/                  # Remote state S3 bucket and DynamoDB lock table setup
    └── main.tf
```

---

## Two-Layer Access Security Model

1. **Layer 1: Cloudflare Zero Trust Access Gate (Edge Authentication)**
   - Before traffic reaches AWS, visitors hit Cloudflare's edge.
   - Cloudflare presents an authentication screen (Email One-Time PIN or Username/Password via Cloudflare Access).
   - Only approved evaluator/reviewer emails listed in `allowed_user_emails` can pass.
   - All unauthorized traffic, web scanners, and bots are dropped at Cloudflare with HTTP 403 / Login Prompt.

2. **Layer 2: Encore Application Spotify Sign-in (App Authentication)**
   - Once past the Cloudflare Access gate, users see Encore's welcome screen.
   - Users still sign in with their Spotify account to authenticate with Encore, load their music profile, and participate in listening rooms.

---

## Running the Infrastructure

### AWS Setup

```sh
cd infra/aws
terraform init
terraform plan
terraform apply
```

### Cloudflare Setup

Set `CLOUDFLARE_API_TOKEN` in your environment, then:

```sh
cd infra/cloudflare
terraform init
terraform plan -var="cloudflare_account_id=..." -var="cloudflare_zone_id=..." -var="domain=encore.yourdomain.com" -var="alb_dns_name=..." -var='allowed_user_emails=["reviewer@example.com"]'
terraform apply
```
