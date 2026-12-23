# Encore Terraform

Use a separate encrypted, locked S3 state for each of the AWS, primary Cloudflare and legacy Cloudflare roots. Do not point one root at another root's state.

- **[`aws/`](aws/)** describes the ECS app and PostgreSQL services, network, EFS storage, ECR retention and signing profile. Secrets Manager containers are read-only metadata lookups. ECS retrieves secret values at task launch; Terraform does not manage secret versions.
- **[`cloudflare-demo/`](cloudflare-demo/)** describes the primary DNS record, Access application, named reviewer policy and tunnel ingress for `dancewithencore.com`. The dedicated tunnel is a metadata lookup, not a managed tunnel. The separate visitor approval policy is not managed here. Do not add approver addresses to Terraform inputs, plans or state.
- **[`cloudflare/`](cloudflare/)** is the separate legacy `hitsbyencore.com` root, not a second owner of the primary edge. Its provider requests a tunnel credential during normal refresh. Do not refresh this root or enable legacy routing or bypass policies as part of reconciliation.
- **[`bootstrap/`](bootstrap/)** describes the state bucket and lock table. Its owning state is unverified; do not recreate or adopt the backend resources as part of reconciliation.

## Reconciliation checks

Initialise with the existing lock file and approved backend settings. Use private inputs and supply `CLOUDFLARE_API_TOKEN` only through the environment, including when planning the AWS root. Keep credentials, private inputs, state and plan artefacts out of Git.

The [reconciliation](https://github.com/jwilliams99/corto-challenge/issues/297) requires a fresh, locked `terraform plan -detailed-exitcode` returning `0` (`No changes`) for each root. An import preview is not a no-change plan. Run only independently reviewed, explicitly authorised CLI imports. Do not run `terraform apply` for this reconciliation.
