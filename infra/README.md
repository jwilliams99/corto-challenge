# Infrastructure

Infrastructure as code is planned for phase 4. The local Docker build and Compose file at the repository root are the phase 1 run path.

Persistence uses PostgreSQL in a container rather than Amazon RDS. Locally it is the `postgres` Compose service with the `postgres-data` volume. In phase 4 the ECS task must attach a persistent volume for PostgreSQL; the mechanism, backups and retention require review with the Terraform.
