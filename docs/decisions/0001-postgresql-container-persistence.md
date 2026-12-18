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
- In AWS, run PostgreSQL in ECS with an Amazon EFS persistent volume attached to the task
  rather than using Amazon RDS. Both the unified application container (serving static UI and API on port 3000)
  and PostgreSQL run in ECS Fargate; backups, retention and recovery are managed via Terraform in Phase 6.

## Consequences

- The local Docker environment requires `POSTGRES_USER`, `POSTGRES_DB` and
  `POSTGRES_PASSWORD` in `.env`; the password must never be committed.
- The API still uses in-memory stores in phase 1. Application persistence,
  an ORM/data-access layer and versioned reversible migrations are phase 2 work
  and must follow the migration rules before any schema is created.
- ECS persistent storage (Amazon EFS) and backup/restore must be designed before the Phase 6
  deployment; a single persistent volume also constrains task scaling and
  availability.
