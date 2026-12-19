# 🎵 Encore phase 3 room and queue persistence plan

Created: 2026-12-18 15:52 Australia/Sydney
Completed: Not completed
Approved by: Jason Williams
Approved date: 2026-12-19 Australia/Sydney
Mirrors: None

This document breaks Phase 3 of [`encore.md`](encore.md) into bounded merge units,
acceptance criteria and required validation. Where this document and the parent plan differ, the parent plan
is authoritative until the deviation process reconciles them.

## 🟡 Phase status

🟡 In Progress

Phase 3 was approved by Jason Williams on 19 December 2026 Australia/Sydney.
Phase 3 follows the merged completion of Phase 2 ([`complete/encore_phase_2_db_auth_persistence.md`](complete/encore_phase_2_db_auth_persistence.md)).
Work proceeds merge unit by merge unit, starting with MU1 (Room and queue schema migration).

## 🎯 Outcome

Persistent party rooms, invitations, and race-safe queue mutations backed by PostgreSQL:

- **Room & Invitation Schema Migrations**: Versioned Knex migrations creating `rooms`, `memberships`, `invitations`, and `queue_items` tables.
- **Host Authority Recovery**: Hosts recover full authority over active rooms upon browser reload or reconnect through their authenticated account.
- **Invitation Lifecycle**: Expiring invitation tokens with server-side revocation and regeneration.
- **Atomic Concurrency & Revision Safety**: Race-safe queue updates rejecting stale revisions with optimistic conflict handling.

## 📦 Scope and non-goals

**In scope (Phase 3):**

- Reversible migration `0003_rooms_invitations_queue.ts`.
- `RoomRepository` and `QueueRepository` with parameterised queries and transaction helpers.
- Refactoring `api/src/api.ts` room state to use database repositories.
- Invitation creation, verification, revocation, and expiration.
- Atomic revision increments and stale-revision rejection (409 Conflict).

**Out of scope:**

- User profiles and custom DJ personality prompts (Phase 4).
- Conversational DJ chat (Phase 5).
- Cloud deployment and CI/CD (Phase 6).

## 📜 Preserved contracts and invariants

- Host authority requires authenticated room owner account plus timing-safe verification.
- Reversible migrations with tested rollback.
- Optimistic queue revisions prevent concurrent request overwrites.
- Existing shared room contracts and preview stubs preserved.

## 🚦 Pre-implementation gates

### 🔎 Prior-art and reuse check

- **Existing modules reused:** `api/src/db/connection.ts`, `api/src/auth.ts`, `api/src/http.ts`, `shared/src/index.ts`.
- **New abstractions introduced:** `0003_rooms_invitations_queue.ts`, `KnexRoomRepository`, `KnexQueueRepository`.
- **Existing patterns preserved:** Parameterised Knex queries, isolated test schemas (`searchPath`), composite keys for idempotent mutations, explicit data-scoping to authenticated accounts.

### 🛡️ Threat model

- **Assets at risk:** Party host tokens, guest invite tokens, room state, queue integrity.
- **Threats:** Host key hijacking, unauthorized room deletion/closure, cross-room queue manipulation, invite link reuse after host revocation.
- **Mitigations:**
  - Host authority verified against session account identity and stored room owner ID.
  - Invitations expire with server-enforced TTLs and explicit revocation tracking.
  - Row-level locks and revision counters prevent concurrent write corruption and duplicate track injection.

## 🧩 Merge units

Execution order: **MU1 → MU2 → MU3 → MU4**.

### ✅ 🗄️ MU1 · Room and queue schema migration

### Status

✅ Complete

### Implementation steps

- Step: P3.1
  Status: ✅ Complete
  Implementation action: Create reversible migration `0003_rooms_invitations_queue.ts` creating `rooms`, `memberships`, `invitations`, and `queue_items` tables with proper foreign keys, constraints, indexes, and idempotent `hasTable` guards.
  Verification action: Run `node --test api/src/db/migrations.test.ts` to assert table and column creation, rollback drop, and clean re-run in isolated test schema.
  Evidence: PR #73, merge commit `e796c4b`; migration `0003_rooms_invitations_queue.ts`, test in `api/src/db/migrations.test.ts` passing up/down/re-run in isolated test schema, 73 tests passing cleanly, Playwright e2e green.

### Validation boundary

- Reversible migration up, rollback, and re-run pass cleanly in an isolated test schema.
- All foreign key constraints cascade to `rooms.id` and `accounts.id`.
- `npm run check` and `npm run test:e2e` pass cleanly.

### Merge boundary

- PR #73 merged to `main` (commit `e796c4b`).

### 🔎 🏠 MU2 · Room repository & reload authority recovery

### Status

🔎 Under Review

### Implementation steps

- Step: P3.2
  Status: 🔎 Under Review
  Implementation action: Implement `RoomRepository` with Knex parameterised queries; refactor `api/src/api.ts` room endpoints to persist rooms in PostgreSQL; enable host authority recovery upon page reload via session account ID.
  Verification action: Run `node --test api/src/api.test.ts` and `api/src/repositories/repositories.test.ts`.
  Evidence: `KnexRoomRepository` and `InMemoryRoomRepository` implemented in `api/src/repositories/room-repository.ts`, wired into `api/src/api.ts` and `api/src/server.ts`, integration tests passing in `api/src/repositories/repositories.test.ts` and `api/src/api.test.ts`, 75 tests passing cleanly, Playwright e2e green.

### Validation boundary

- Room lifecycle (create, read, update, delete) persists across server restart.
- Host authority is recovered automatically for authenticated room owners without relying on volatile cookies.
- Guest operations cannot perform host actions.

### Merge boundary

- PR merged to `main`.

### 📝 🎟️ MU3 · Invitation lifecycle & revocation

### Status

🔵 Not Started

### Implementation steps

- Step: P3.3
  Status: ⚪ Not Started
  Implementation action: Implement invitation repository and API endpoints to issue, verify, expire, and revoke party invitations with membership tracking.
  Verification action: Run `node --test api/src/api.test.ts`.
  Evidence: pending

### Validation boundary

- Revoked or expired invitations return 404/410.
- Reissued invitation links invalidate prior active invite keys.

### Merge boundary

- PR merged to `main`.

### 📝 🔄 MU4 · Race-safe queue revisions & conflict handling

### Status

🔵 Not Started

### Implementation steps

- Step: P3.4
  Status: ⚪ Not Started
  Implementation action: Implement transactional queue mutations with row-level locks and optimistic revision conflict rejection (409 Conflict) on concurrent or stale updates.
  Verification action: Concurrency integration test in `api/src/api.test.ts`.
  Evidence: pending

### Validation boundary

- Concurrent duplicate track requests suppress duplicates.
- Stale revision writes return 409 Conflict without corrupting room queue state.

### Merge boundary

- PR merged to `main`.

## 📊 Verification matrix

| Evidence required                            | Merge unit | Current state       |
| -------------------------------------------- | ---------- | ------------------- |
| Room and queue Knex migrations with rollback | MU1        | ✅ Complete         |
| Host authority recovery across reload        | MU2        | 🔎 Under Review     |
| Invitation revocation and expiry rejection   | MU3        | 📝 Pending Approval |
| Concurrent duplicate request suppression     | MU4        | 📝 Pending Approval |

## ⚠️ Risks and unresolved decisions

- **Deadlocks on high-concurrency room mutations:** Transaction isolation level will use `Read Committed` with row-level locking on active room rows to guarantee serialised revisions without deadlocks.

## 📝 Deviations

None recorded.
