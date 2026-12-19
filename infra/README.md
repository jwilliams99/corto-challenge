# Infrastructure as Code (Terraform)

Infrastructure definitions for Encore's AWS deployment, managed via Terraform in `ap-southeast-2` (Sydney).

## Architecture Overview

- **State Management**: Remote S3 bucket (`encore-tf-state-716304369839`) with AES256 server-side encryption and versioning, paired with DynamoDB lock table (`encore-tf-locks`) in `ap-southeast-2`.
- **VPC & Networking** (`modules/vpc`):
  - Multi-AZ VPC (`10.0.0.0/16`) spanning `ap-southeast-2a` and `ap-southeast-2b`.
  - 2 Public subnets with Internet Gateway and Elastic IP NAT Gateway.
  - 2 Private subnets with default route to NAT Gateway for outbound traffic.
- **Security Groups** (`modules/security_groups`):
  - ALB Security Group: Inbound HTTP (80) & HTTPS (443) from public internet.
  - Application Security Group: Inbound port 3000 strictly restricted to traffic from the ALB security group.
  - PostgreSQL Security Group: Inbound port 5432 strictly restricted to the Application security group.
  - EFS Security Group: Inbound NFS (port 2049) strictly restricted to the PostgreSQL container security group.
- **Container Delivery** (Phases 6 MU2–MU4):
  - ECR repository for storing unified container images.
  - ECS Fargate service hosting the unified container (`ui` static export + `api` server) on port 3000 behind ALB.
  - PostgreSQL container on ECS Fargate mounting persistent storage from Amazon EFS.

## Directory Layout

```
infra/
├── backend.tf                  # Remote S3 backend & DynamoDB lock table config
├── versions.tf                 # Terraform & AWS provider constraints
├── variables.tf                # Region, environment, CIDR blocks, AZs
├── main.tf                     # Root module wiring
├── outputs.tf                  # VPC and security group output IDs
├── bootstrap/                  # One-time S3 bucket and DynamoDB lock table provisioner
│   └── main.tf
└── modules/
    ├── vpc/                    # VPC, subnets, IGW, NAT GW, route tables
    │   ├── main.tf
    │   ├── variables.tf
    │   └── outputs.tf
    └── security_groups/        # ALB, app, postgres, and EFS security groups
        ├── main.tf
        ├── variables.tf
        └── outputs.tf
```

## Setup & Execution

### Prerequisites

- AWS CLI configured with credentials in `ap-southeast-2`.
- Terraform ≥ 1.5.0.

### Initialising & Validating

```sh
cd infra
terraform init
terraform validate
terraform plan
```
