# 🎵 Encore phase 3 room and queue persistence plan

Created: 2026-12-18 15:52 Australia/Sydney
Completed: 2026-12-19 Australia/Sydney
Approved by: Jason Williams
Approved date: 2026-12-19 Australia/Sydney
Mirrors: None

This document breaks Phase 3 of [`encore.md`](encore.md) into bounded merge units,
acceptance criteria and required validation. Where this document and the parent plan differ, the parent plan
is authoritative until the deviation process reconciles them.

## 🟢 Phase status

🟢 Complete

Phase 3 was approved by Jason Williams on 19 December 2026 Australia/Sydney and completed on 19 December 2026 Australia/Sydney.
All merge units (MU1–MU4) are complete and merged to main:

- MU1: Reversible Knex migration `0003_rooms_invitations_queue.ts` merged via PR #73 (commit `e796c4b`).
- MU2: Room repository & reload authority recovery merged via PR #76 (commit `e74416b`).
- MU3: Invitation lifecycle, membership tracking, and revocation merged via PR #84 (commit `a39ddc0`).
- MU4: Race-safe queue revisions and conflict handling merged via PR #89 (commit `5065818`).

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

- Host authority requires an authenticated room owner account; when `x-host-key` is absent (such as on browser reload or reconnect), the verified owner account alone grants host authority; when `x-host-key` is presented, it must match the stored host key digest.
- Room credentials (`host_key`, `guest_key`) must be hashed with SHA-256 at rest in PostgreSQL, adhering to token-at-rest protection invariants.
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
- **Threats:** Host key theft/hijacking, unauthorized room deletion/closure, cross-room queue manipulation, invite link reuse after host revocation, concurrent quota bypass.
- **Mitigations:**
  - Room credentials stored as one-way SHA-256 digests (`hashRoomKey(key)`) in PostgreSQL (`rooms.host_key`, `rooms.guest_key`), preventing credential compromise from database breaches.
  - Host authority requires the authenticated owner account; a stolen host key without the owner account grants no host privileges; conversely, owner session compromise bypasses host-key protection (accepted operational trade-off for browser reload recovery).
  - Row-level locking (`forUpdate()`) and transactional quota/capacity checks prevent concurrent race conditions (TOCTOU).
  - Invitations expire with server-enforced TTLs and explicit revocation tracking.
  - Revision counters prevent concurrent write corruption and duplicate track injection.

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

### ✅ 🏠 MU2 · Room repository & reload authority recovery

### Status

✅ Complete

### Implementation steps

- Step: P3.2
  Status: ✅ Complete
  Implementation action: Implement `RoomRepository` with Knex parameterised queries; refactor `api/src/api.ts` room endpoints to persist rooms in PostgreSQL; enable host authority recovery upon page reload via session account ID.
  Verification action: Run `node --test api/src/api.test.ts` and `api/src/repositories/repositories.test.ts`.
  Evidence: PR #76, merge commit `e74416b`; `KnexRoomRepository` and `InMemoryRoomRepository` implemented with SHA-256 token hashing at rest, atomic transactional quota eviction, host authority recovery on reload, 75 tests passing cleanly, Playwright e2e green.

### Validation boundary

- Room lifecycle (create, read, update, delete) persists across server restart.
- Host authority is recovered automatically for authenticated room owners without relying on volatile cookies.
- Guest operations cannot perform host actions.

### Merge boundary

- PR #76 merged to `main` (commit `e74416b`).

### ✅ 🎟️ MU3 · Invitation lifecycle & revocation

### Status

✅ Complete

### Implementation steps

- Step: P3.3
  Status: ✅ Complete
  Implementation action: Implement invitation repository and API endpoints to issue, verify, expire, and revoke party invitations with membership tracking.
  Verification action: Run `node --test api/src/api.test.ts`.
  Evidence: PR #84, merge commit `a39ddc0`; `KnexInvitationRepository` and `InMemoryInvitationRepository` in `api/src/repositories/invitation-repository.ts` with SHA-256 token hashing at rest, membership tracking in `memberships` table, endpoints `POST /api/party/invitations`, `DELETE /api/party/invitations`, `GET /api/party/members` wired in `api.ts`, strict revocation invalidation with `guest_key` rotation, negative authorisation and cross-room scope-leak tests passing, 82 tests passing cleanly, Playwright e2e green.

### Validation boundary

- Revoked or expired invitations return 404/410.
- Reissued invitation links invalidate prior active invite keys.

### Merge boundary

- PR #84 merged to `main` (commit `a39ddc0`).

### ✅ 🔄 MU4 · Race-safe queue revisions & conflict handling

### Status

✅ Complete

### Implementation steps

- Step: P3.4
  Status: ✅ Complete
  Implementation action: Implement transactional queue mutations with row-level locks and optimistic revision conflict rejection (409 Conflict) on concurrent or stale updates.
  Verification action: Concurrency integration test in `api/src/repositories/repositories.test.ts` (line 647+).
  Evidence: PR #89, merge commit `5065818`; `KnexQueueRepository` and `InMemoryQueueRepository` in `api/src/repositories/queue-repository.ts` with transactional `forUpdate` room-row locking in `addTrack`, atomic position calculation and duplicate suppression, conditional `expectedRevision` check-and-set in `updateCurrentTrack`, wired into `api/src/api.ts` and `api/src/server.ts` replacing `requestsMap`, stale revision rejection with 409 Conflict, PostgreSQL concurrency integration tests in `api/src/repositories/repositories.test.ts`, 87 tests passing cleanly, Playwright e2e green.

### Validation boundary

- Concurrent duplicate track requests suppress duplicates.
- Stale revision writes return 409 Conflict without corrupting room queue state.

### Merge boundary

- PR #89 merged to `main` (commit `5065818`).

## 📊 Verification matrix

| Evidence required                            | Merge unit | Current state |
| -------------------------------------------- | ---------- | ------------- |
| Room and queue Knex migrations with rollback | MU1        | ✅ Complete   |
| Host authority recovery across reload        | MU2        | ✅ Complete   |
| Invitation revocation and expiry rejection   | MU3        | ✅ Complete   |
| Concurrent duplicate request suppression     | MU4        | ✅ Complete   |

## ⚠️ Risks and unresolved decisions

- **Deadlocks on high-concurrency room mutations:** Transaction isolation level will use `Read Committed` with row-level locking on active room rows to guarantee serialised revisions without deadlocks.

## 📝 Deviations

### Security tests landed in green commit rather than red-first commit (MU2)

- Date: 2026-12-19 Australia/Sydney
- Recorded by: Oz agent (Warp)
- Deviation: The initial red commit (`4e95819`) covered RoomRepository CRUD assertions; the negative authorisation tests (guest 403, guest-without-token 404) and host authority recovery tests landed in the green commit (`0fff358`).
- Reason: Initial test scaffolding focused on the repository contract before full API wiring.
- Impact: Retroactive demonstration confirmed that the negative authorisation and reload tests fail as expected against the pre-implementation baseline; no scope was bypassed.
- Requires re-approval: no (governance deviation recorded for audit traceability).

### Hoisted batch timestamp in InMemoryListeningItemRepository.upsertMany

- Date: 2026-12-19 Australia/Sydney
- Recorded by: Oz agent (Warp)
- Deviation: In `api/src/repositories/listening-item-repository.ts`, hoisted `importedAt = new Date().toISOString()` to the batch level rather than generating a per-item timestamp within the loop.
- Reason: Fixed transient millisecond jitter in `api.test.ts:327` where items within the same batch crossed a millisecond boundary, inverting the tie-breaking sort order. Aligns in-memory batch behavior with Knex single-statement batch semantics.
- Impact: Test harness stability fix for listening item repository; no functional API contract change.
- Requires re-approval: no.

### Concurrency integration tests located in repositories.test.ts rather than api.test.ts (MU4)

- Date: 2026-12-19 Australia/Sydney
- Recorded by: Oz agent (Warp)
- Deviation: Plan step P3.4 verification action specified "Concurrency integration test in api/src/api.test.ts"; the delivered concurrency integration tests were placed in `api/src/repositories/repositories.test.ts` (line 647+).
- Reason: The default `setup()` stack in `api.test.ts` runs on `InMemoryQueueRepository`, which executes synchronously without internal microtask suspension and cannot exercise genuine PostgreSQL row-level locks (`forUpdate`), transaction rollback, or database constraints. `repositories.test.ts` executes against live PostgreSQL with Knex, providing meaningful verification of race conditions.
- Impact: True multi-promise concurrency (`Promise.all`) verified against PostgreSQL; no verification gap.
- Requires re-approval: no.

### PR #89 remediation landed in single commit without separate red commit (MU4)

- Date: 2026-12-19 Australia/Sydney
- Recorded by: Oz agent (Warp)
- Deviation: Remediation of PR #89 findings (transactional `forUpdate` locking, atomic check-and-set, and PostgreSQL concurrency tests) was committed together in commit `563e13d` without a preceding standalone `[tdd-red]` commit.
- Reason: Tests and transactional implementations were developed and validated together during review remediation.
- Impact: Retroactive demonstration confirmed that the concurrency test fails as expected against the pre-remediation baseline `b5280d3` ("Exactly one concurrent add must succeed: false !== true"); no behavioural scope was bypassed.
- Requires re-approval: no.
