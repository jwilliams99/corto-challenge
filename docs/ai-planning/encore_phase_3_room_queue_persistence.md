# 🎵 Encore phase 3 room and queue persistence plan

Created: 2026-12-18 15:52 Australia/Sydney
Completed: Not completed
Approved by: Pending — explicit human approval required
Approved date: Pending
Mirrors: None

This document breaks Phase 3 of [`encore.md`](encore.md) into bounded merge units,
acceptance criteria and required validation. It is **preparation only** and does not
authorise implementation. Where this document and the parent plan differ, the parent plan
is authoritative until the deviation process reconciles them.

## 🔵 Phase status

🔵 Not Started

Phase 3 follows the merged completion of Phase 2 ([`encore_phase_2_db_auth_persistence.md`](encore_phase_2_db_auth_persistence.md)).
It is prepared here for review and explicit human approval; no Phase 3 implementation may begin until this plan
is approved with its pre-implementation gates confirmed.

## 🎯 Outcome

Persistent party rooms, invitations, and race-safe queue mutations backed by PostgreSQL:

- **Room & Invitation Schema Migrations**: Versioned Knex migrations creating `rooms`, `memberships`, `invitations`, and `queue_items` tables.
- **Host Authority Recovery**: Hosts recover full authority over active rooms upon browser reload or reconnect through their authenticated account.
- **Invitation Lifecycle**: Expiring invitation tokens with server-side revocation and regeneration.
- **Atomic Concurrency & Revision Safety**: Race-safe queue updates rejecting stale revisions with optimistic conflict handling.

## 📦 Scope and non-goals

**In scope (Phase 3):**

- Reversible migration `0002_rooms_invitations_queue.ts`.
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

## 🧩 Merge units

Execution order: **MU1 → MU2 → MU3 → MU4**.

### 📝 🗄️ MU1 · Room and queue schema migration

- **Status:** 📝 Pending Approval
- **Scope:** Create reversible migration for `rooms`, `memberships`, `invitations`, and `queue_items` with unique indexes, foreign keys, and cascading deletes.
- **Acceptance criteria:** Migration runs up cleanly, rolls back down cleanly, and enforces referential integrity.
- **Required validation:** Migration up/down test against PostgreSQL.

### 📝 🏠 MU2 · Room repository & reload authority recovery

- **Status:** 📝 Pending Approval
- **Scope:** Implement `RoomRepository`; refactor `api/src/api.ts` room endpoints; enable host authority recovery upon page reload via session account.
- **Acceptance criteria:** Hosts retain ownership across reloads; guests cannot perform host actions; rooms survive server restart.
- **Required validation:** Integration tests in `api/src/api.test.ts`.

### 📝 🎟️ MU3 · Invitation lifecycle & revocation

- **Status:** 📝 Pending Approval
- **Scope:** Add endpoints and repository methods to issue, verify, expire, and revoke party invitations.
- **Acceptance criteria:** Revoked and expired invitations are rejected; hosts can regenerate invite links.
- **Required validation:** API tests for invite revocation and expiry.

### 📝 🔄 MU4 · Race-safe queue revisions & conflict handling

- **Status:** 📝 Pending Approval
- **Scope:** Implement transactional queue mutation service with row-level locks / conditional revision increments; reject stale writes with 409 Conflict.
- **Acceptance criteria:** Concurrent duplicate requests create one entry; stale revision updates are cleanly rejected.
- **Required validation:** Concurrency integration tests against PostgreSQL.

## 📊 Verification matrix

| Evidence required                            | Merge unit | Current state       |
| -------------------------------------------- | ---------- | ------------------- |
| Room and queue Knex migrations with rollback | MU1        | 📝 Pending Approval |
| Host authority recovery across reload        | MU2        | 📝 Pending Approval |
| Invitation revocation and expiry rejection   | MU3        | 📝 Pending Approval |
| Concurrent duplicate request suppression     | MU4        | 📝 Pending Approval |

## ⚠️ Risks and unresolved decisions

- **Deadlocks on high-concurrency room mutations:** Transaction isolation level will use `Read Committed` with row-level locking on active room rows to guarantee serialised revisions without deadlocks.

## 📝 Deviations

None recorded.
