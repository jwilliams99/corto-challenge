# 0001 · PostgreSQL container persistence

- Date: 2026-12-18
- Status: Accepted

## Context

Encore's prototype stores accounts, sessions and party rooms in process memory, so
a restart loses all state. The handoff proposed DynamoDB as a candidate for
persistent parties and DJ state, and the delivery plan listed RDS-style managed
storage as an open option. Jason selected PostgreSQL running in a container with
a persistent volume in ECS instead.

## Decision

- Use PostgreSQL as the persistence backend.
- Locally, run PostgreSQL as a separate container in `compose.yaml`, backed by the
  named Docker volume `postgres-data` and published only on loopback
  (`127.0.0.1:5433`).
- In AWS, run PostgreSQL in ECS with a persistent volume attached to the task
  rather than using Amazon RDS. The volume mechanism (for example EFS), backups,
  retention and recovery are to be verified and reviewed with the Terraform in
  phase 4.

## Consequences

- The local Docker environment requires `POSTGRES_USER`, `POSTGRES_DB` and
  `POSTGRES_PASSWORD` in `.env`; the password must never be committed.
- The API still uses in-memory stores in phase 1. Application persistence,
  an ORM/data-access layer and versioned reversible migrations are phase 2 work
  and must follow the migration rules before any schema is created.
- ECS persistent storage and backup/restore must be designed before the phase 4
  deployment; a single persistent volume also constrains task scaling and
  availability.
