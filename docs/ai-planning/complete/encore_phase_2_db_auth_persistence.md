# 🎵 Encore phase 2 database and auth persistence plan

Created: 2026-12-18 15:50 Australia/Sydney
Completed: 2026-12-19 Australia/Sydney
Approved by: Jason Williams
Approved date: 2026-12-18 15:42 Australia/Sydney
Mirrors: None

This document breaks Phase 2 of [`encore.md`](encore.md) into bounded merge units,
acceptance criteria and required validation. It inherits the outcome, decisions and
constraints of the parent plan. Where this document and the parent plan differ, the parent plan
is authoritative until the deviation process reconciles them.

## 🟢 Phase status

🟢 Complete

Phase 2 was approved by Jason Williams on 18 December 2026 15:42 Australia/Sydney and re-closed on 19 December 2026 Australia/Sydney following completion of appended units MU6 and MU7.
All merge units (MU1–MU7) are complete and merged to main:

- MU1–MU5: foundational Knex migrations, accounts, sessions, repositories, and Evaluator Demo Mode merged via PR #6 and verified via PR #19.
- MU7: encryption-key provisioning and fail-fast hardening merged via PR #21 (commit `268320b`).
- MU6: per-user song history persistence and play tracking merged via PR #26 (commit `0ae2af3`).

## 🎯 Outcome

A robust PostgreSQL persistence foundation and data-access layer for Encore built in accordance with
`DATABASE_MIGRATIONS.md`, replacing ephemeral in-memory session maps and adding Evaluator Demo Mode:

- **PostgreSQL Persistence & Knex ORM**: App database access is migrated to Knex with the `pg` driver
  and versioned, reversible up/down migrations.
- **Persistent Accounts, Sessions & Connections**: Verified Spotify identities, session tokens, and MetaBrainz
  listening consent records persist across application restarts.
- **Zero-Credential Evaluator Demo Mode**: A reviewer entry path that bypasses Spotify Developer Mode allowlist limits,
  granting instant authenticated access preloaded with realistic test listening histories.
- **Migration & Database Discipline**: Automated tests verifying migrations run cleanly on empty and existing
  databases, with verified rollback paths.

## 📦 Scope and non-goals

**In scope (Phase 2):**

- Knex ORM configuration and database connection pool in `api/src/db/`.
- Reversible migration `0001_auth_sessions.ts` creating `accounts`, `sessions`, and `listening_connections` tables.
- Repository layer (`api/src/repositories/`) with parameterised queries replacing in-memory `accounts` and `sessions` in `auth.ts`.
- Evaluator Demo Mode (`POST /api/auth/demo`) creating a pre-populated authenticated session.
- Migration verification tests on clean and existing databases per `DATABASE_MIGRATIONS.md`.
- Per-user song history persistence (MU6, appended post-completion, pending approval): imported provider listening items (display-only) and in-app play history.
- Encryption-key provisioning and fail-fast hardening (MU7, appended post-completion, pending approval) per the threat model and GitHub issue #7.

**Out of scope (deferred to later phases):**

- Room, invitation, and queue table migrations (Phase 3).
- User musical profiles and custom DJs with personality prompts (Phase 4).
- Conversational DJ chat and music adaptation (Phase 5).
- AWS ECS and Terraform infrastructure (Phase 6).
- Final latency benchmarking and submission packaging (Phase 7).

## 📜 Preserved contracts and invariants

- Every schema change must be represented as a versioned, reversible migration.
- Spotify listening data remains strictly display-only and is never marked AI-eligible.
- Session tokens are stored securely; sessions expire per TTL and can be revoked on logout.
- No direct raw SQL in route handlers; all database calls go through repositories.

## 🚦 Pre-implementation gates

### 🔎 Prior-art and reuse check

- **Existing modules reused:** `api/src/auth.ts`, `shared/src/index.ts`, `compose.yaml` (existing PostgreSQL service).
- **New abstractions introduced:** Knex migration runner, `AccountRepository`, `SessionRepository`.

### 🛡️ Threat model

- **Assets at risk:** Session tokens, provider tokens, account identifiers.
- **Mitigations:** Parameterised queries prevent SQL injection; sessions stored hashed with expiry; database published only on loopback.

## 🧩 Merge units

Execution order: **MU1 → MU2 → MU3 → MU4 → MU5** — completed. Appended post-completion units, pending approval: **MU7 → MU6** (MU7 first, remediating critical issue #7).

### ✅ 🗄️ MU1 · Knex ORM configuration & migration framework

- **Status:** ✅ Complete — Knex configured with `pg` driver, pool connection helper, knexfile, and migration scripts
- **Scope:** Add Knex and `pg` dependencies; configure database connection pool and migration scripts (`migrate:latest`, `migrate:rollback`); verify connection to Compose PostgreSQL container.
- **Acceptance criteria:** Knex connects cleanly to local PostgreSQL container; migration commands run without error.
- **Required validation:** Connection test, `npm run typecheck`.

### ✅ 📜 MU2 · Auth and sessions schema migration

- **Status:** ✅ Complete — reversible migration 0001 creates accounts, sessions and listening_connections with rollback verified
- **Scope:** Create reversible migration creating `accounts`, `sessions`, and `listening_connections` tables with proper foreign keys, constraints, and indexes.
- **Acceptance criteria:** Migration runs up cleanly on empty DB, rolls back down cleanly, and re-runs cleanly.
- **Required validation:** Migration up/down integration test against PostgreSQL.

### ✅ 👤 MU3 · Repository layer and auth refactoring

- **Status:** ✅ Complete — KnexAccountRepository and KnexSessionRepository implemented with parameterised queries; createAuth refactored to persist sessions and accounts across server restarts
- **Scope:** Implement `AccountRepository` and `SessionRepository` with parameterised queries; refactor `api/src/auth.ts` to use repositories.
- **Acceptance criteria:** Sign-in, session reading, token refresh, and logout all operate against PostgreSQL; sessions survive server restart.
- **Required validation:** Unit and integration tests in `api/src/auth.test.ts` and `api/src/repositories/repositories.test.ts`.

### ✅ 🎭 MU4 · Evaluator demo mode

- **Status:** ✅ Complete — PR #6 merged into main (commit `2e7c984`); delivers zero-credential evaluator demo mode, base AES-256-GCM token encryption, SHA-256 session key hashing, and atomic account upserts
- **Scope:** Add `/api/auth/demo` endpoint creating an authenticated reviewer session preloaded with curated listening history.
- **Acceptance criteria:** Evaluators can click demo mode on welcome screen and enter app without Spotify credentials.
- **Required validation:** Browser test in `tests/e2e/party.mjs` and integration test in `api/src/api.test.ts`.
- **Evidence:** PR #6, merge commit `2e7c984`; 55 unit and integration tests passing, Playwright e2e green.

### ✅ 📋 MU5 · Verification and Phase 2 evidence record

- **Status:** ✅ Complete — full verification suite green (`npm run check` and `npm run test:e2e` passing); session restart persistence, migration reversibility, session key hashing, and token at-rest encryption verified; Phase 2 closed out
- **Scope:** Run full verification suite (`npm run check` and `npm run test:e2e`), verify restart persistence, record evidence in plan, and transition Phase 2 to `🟢 Complete`.
- **Acceptance criteria:** All tests pass, build succeeds, documentation is updated, and plan is ready for merge.
- **Required validation:** `npm run check`, `npm run test:e2e`.
- **Evidence:** PR #19 (MU5 verification PR); clean install, `npm run check` (55 tests passing, Prettier clean, TypeScript clean, Next.js static build), `npm run test:e2e` (multi-context Playwright browser journey passing).

### ✅ 🎧 MU6 · Per-user song history persistence (appended post-completion)

- **Status:** ✅ Complete — PR #26 merged into main (commit `0ae2af3`); delivers migration `0002_listening_history.ts` with idempotent table guards, `ListeningItemRepository` and `TrackPlayRepository`, display-only Spotify history import and persistence, ListenBrainz recent listen import, in-app track play recording, user deletion endpoints, and verified scope-leak isolation excluding imported Spotify listening data from DJ recommendation model inputs
- **Scope:** Reversible migration `0002_listening_history.ts` creating `listening_items` (imported provider songs:
  `account_id` FK cascade, `provider`, provider item key, `title`, `artist`, `played_at`, `imported_at`, idempotent
  unique key, index on `(account_id, provider, played_at)`) and `track_plays` (in-app play history: `account_id` FK
  cascade, track reference, source, proposal-time genre label, `played_at`). `ListeningItemRepository` and
  `TrackPlayRepository` with parameterised upsert/read/delete. Import Spotify recent plays at the login callback,
  ListenBrainz listens on connect, and upsert on each display refresh; record in-app plays when a track starts.
  Per-provider user-facing deletion controls. Imported Spotify data remains strictly display-only; the DJ pipeline
  never reads `listening_items`; genre signals come only from `track_plays` proposal-time labels (consumed in Phase 4).
- **Acceptance criteria:** Displayed provider songs persist across restart; re-imports are idempotent; play history
  records each in-app play per account; deletion controls remove imported history; recommendation inputs provably
  exclude `listening_items`.
- **Required validation:** Red-first migration up/down tests in an isolated schema; repository integration tests
  against PostgreSQL; integration test asserting provider-fetch import and stored history persistence; scope-leak test asserting model inputs
  exclude imported Spotify data.
- **Evidence:** PR #26, merge commit `0ae2af3`; migration `0002_listening_history.ts`, `ListeningItemRepository`, `TrackPlayRepository`, 69 tests passing cleanly (`npm run check`), Playwright e2e passing (`npm run test:e2e`).

### ✅ 🔐 MU7 · Encryption key provisioning and fail-fast hardening (GitHub issue #7, appended post-completion)

- **Status:** ✅ Complete — PR #21 merged into main (commit `268320b`); delivers `ENCORE_TOKEN_KEY` fail-fast validation in production, environment/Compose wiring, key-rotation session invalidation, and server repository wiring; closes GitHub issue #7. Legacy plaintext session rows are invalidated gracefully by hashed-key lookup and trigger re-authentication (issue #8 disposition); Docker Compose environment validation is tracked under issue #29.
- **Scope:** Remediate critical issue #7: canonicalise `ENCORE_TOKEN_KEY` as the authoritative secret for AES-256-GCM token at-rest encryption; document it in `.env.example` and wire it into `compose.yaml`; update repository initialization to fail fast at startup if `ENCORE_TOKEN_KEY` is unset, empty, or uses the public fallback constant outside local test/dev environments; add negative tests asserting startup rejection when unconfigured; handle or invalidate legacy session rows created under the fallback constant (issue #8). Base session-key SHA-256 hashing and AES-256-GCM token encryption were delivered by PR #6 (commit `5720b5b`, recorded under MU4) and decryption-failure diagnostics by PR #20 (issue #9 closed); MU7 covers only the remaining provisioning and fail-fast hardening.
- **Acceptance criteria:** `ENCORE_TOKEN_KEY` is documented in `.env.example` and wired into `compose.yaml`; server refuses to start in container/production mode without a valid application key; fallback constant is strictly gated to local test/dev with explicit warning; unit/integration tests assert startup rejection on missing secret.
- **Required validation:** Unit and integration tests asserting fail-closed server startup without `ENCORE_TOKEN_KEY`; Docker Compose environment validation; `npm run check` and `npm run test:e2e`.

## 📊 Verification matrix

| Evidence required                                        | Merge unit | Current state |
| -------------------------------------------------------- | ---------- | ------------- |
| Knex migrations on clean and existing DB with rollback   | MU1, MU2   | ✅ Complete   |
| Persistent sessions across restart                       | MU3        | ✅ Complete   |
| Session key SHA-256 hashing and token at-rest encryption | MU3, MU4   | ✅ Complete   |
| Evaluator demo mode without external credentials         | MU4        | ✅ Complete   |
| Full test suite green (`check` + `e2e`)                  | MU5        | ✅ Complete   |
| Encryption key provisioning and fail-fast hardening (#7) | MU7        | ✅ Complete   |
| Imported provider songs persist across restart           | MU6        | ✅ Complete   |
| Per-user in-app play history                             | MU6        | ✅ Complete   |

## ⚠️ Risks and unresolved decisions

- **PostgreSQL availability:** Local Compose container must be running for persistence tests. Tests check container readiness or spin up an isolated test DB.

## 📝 Deviations

### Owner acceptance of MU4 and token-at-rest scope with deferred follow-up issues (#7–#18)

- Date: 2026-12-19 10:22 Australia/Sydney
- Recorded by: Oz agent (Warp)
- Deviation: PR #6 implemented MU4 while its status was `📝 Pending Approval` with no prior approval record, folded token-at-rest security work into the MU4 PR, and was merged to `main` (commit `2e7c984`) on owner direction with review findings open. Outstanding follow-up items were documented and tracked as GitHub issues #7–#18 (critical issue #7 for encryption-key provisioning fail-fast and env wiring).
- Reason: Jason Williams directed the merge of PR #6 in conversation on 19 December 2026 after outstanding findings were reported; this constitutes explicit owner acceptance under the `AGENTS.md` pull-request review rule.
- Impact: Phase 2 completes with PR #6 and MU5 verification. Critical follow-up item #7 and deferred items #8–#18 are tracked for subsequent development.
- Requires re-approval: yes
- Re-approved by: Jason Williams (merge direction in conversation)
- Re-approved date: 2026-12-19 10:22 Australia/Sydney

### MU6 and MU7 appended after phase completion

- Date: 2026-12-19 09:40 Australia/Sydney
- Updated: 2026-12-19 11:01 Australia/Sydney — reconciled onto the phase close-out landed via PR #19; supersedes the earlier working-tree entry "MU6 and MU7 appended after phase approval" and removes a duplicate draft of the owner-acceptance entry above, which PR #19 landed on `main`.
- Recorded by: Oz agent (Warp)
- Deviation: Phase 2 was closed 🟢 Complete via PR #19, then extended with MU6 (per-user song history persistence) and MU7 (encryption-key provisioning and fail-fast hardening, GitHub issue #7). Appending scope to a completed phase requires this deviation and re-approval; the phase remains 🟢 Complete for MU1–MU5 until approval is granted, then transitions to 🟡 In Progress for the appended units. The originally recorded execution order (MU1 → MU2 → MU3 → MU4 → MU6 → MU7 → MU5) is superseded: MU5 completed first, and the appended order is MU7 → MU6.
- Reason: Jason Williams directed in conversation on 19 December 2026 that displayed songs be imported and persisted in PostgreSQL and that song history be saved per user; MU7 gives the critical issue #7 left open at phase close-out a planned owner, and its remediation is already in flight via PR #21 on owner direction.
- Impact: Phase 2 scope, migration sequence (`0002_listening_history.ts`), verification matrix; Phase 4 consumes `track_plays` for genre continuity. PR #20 delivered decryption-failure diagnostics (issue #9 closed) ahead of this record.
- Requires re-approval: yes — approved by Jason Williams on 19 December 2026
- Re-approved by: Jason Williams
- Re-approved date: 2026-12-19 Australia/Sydney
