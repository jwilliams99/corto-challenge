# 🎵 Encore phase 2 party plan

Created: 2026-12-18 14:06 Australia/Sydney
Completed: Not completed
Approved by: Pending — explicit human approval required
Approved date: Pending
Mirrors: None

This document prepares Phase 2 of [`encore.md`](encore.md) into bounded merge units,
acceptance criteria and required validation. It is **preparation only** and does not
authorise implementation. Where this document and the parent plan differ, the parent plan
is authoritative until the deviation process reconciles them.

## 🔵 Phase status

🔵 Not Started

Phase 2 follows the merged completion of Phase 1 ([`encore_phase_1_foundation.md`](encore_phase_1_foundation.md)).
It is prepared here for review and explicit approval; no Phase 2 implementation may begin until Phase 1 is
complete and this plan is approved with its pre-implementation gates filled.

## 🎯 Outcome

A persistent, reconnectable party platform for Encore built on the Phase 1 foundation:

- accounts, sessions and listening consent survive restarts and are stored in PostgreSQL;
- hosts can reload or reconnect and recover their authority through their Spotify-backed account;
- registered guests join through expiring invitations that hosts can revoke;
- queue updates are atomic, revisioned and race-safe, with duplicate and stale writes rejected;
- rooms, membership, invitations and queue state are stored through a data-access layer with reversible,
  versioned migrations;
- guest and host journeys work on mobile-sized browsers in separate contexts, including expiry, revocation,
  stale revision, reconnect and playback checks.

## 📦 Scope and non-goals

**In scope (Phase 2):**

- PostgreSQL persistence using an ORM/data-access layer and versioned migrations (per `DATABASE_MIGRATIONS.md`).
  Connection configuration, migration scripts, clean/existing database checks, seed/reference handling and
  graceful pool shutdown.
- Persistent Encore accounts, sessions, listening connections and AI-sharing consent.
- Persistent party rooms, memberships, invitations, queue requests, current track/DJ and queue revisions.
- Invitation creation, expiry, revocation and regeneration; closed-party invalidation.
- Optimistic concurrency and stale-revision handling for queue updates; duplicate/current request suppression
  under concurrent access.
- Host authority recovery after reload via authenticated account membership; guest membership tied to registered
  Spotify accounts.
- Browser UI updates for revocation, expiry, stale revision, reconnect, host recovery and mobile viewports.
- Playback checks: one host browser plays audio, guest browsers do not; host stop/next/track selection and
  reconnect behaviour; guest state refresh after host changes.
- Local Docker path includes PostgreSQL migrations; tests cover repository, service, API and browser behaviour.
- Concerts and Merch remain visible UI and API `coming_soon` stubs.

**Out of scope (later phases or explicitly excluded):**

- User-created DJ personality prompts, speech/voice and advanced curation (Phase 3).
- AWS, Terraform, ECS persistent-volume implementation/backups, GitHub Actions/CD (Phase 4). PostgreSQL already
  runs as a local Compose container from Phase 1; Phase 2 connects the API to it.
- Commercial recordings, remote synchronised playback, WebSockets beyond the current polling model (unless
  separately approved), skip voting, reactions, persistent friendship groups, ticketing and commerce.
- Production data migration of existing user data (no production deployment exists).

## 📜 Preserved contracts and invariants

- Existing shared contracts (`previewSchema`, `Track`, `modes`, `DJ`, `Programme`, `changeSchema`,
  `roomSchema`, listening/evidence/recommendation schemas) remain compatible; API additions are additive.
- Concerts and Merch responses keep the exact `{"feature": ..., "status": "coming_soon", "items": []}` shape and
  visible UI screens.
- Every host and invited guest still registers with Encore through Spotify sign-in before using the app;
  invitations never bypass registration.
- The API remains authoritative for rooms, membership, permissions, queue state, expiry and revisions.
- UI never holds provider, OpenRouter, database or encryption secrets.
- Spotify listening data remains display-only and is never sent to OpenRouter or marked AI-eligible.
- ListenBrainz evidence is used only when the listener has enabled consent; disconnect and deletion controls remain
  effective after persistence.
- DJ prompts and model output cannot change permissions, access data or control playback; fallback semantics from
  Phase 1 are preserved.
- Host authority requires the authenticated owner account; guest access requires a valid, unexpired, unrevoked
  invitation and a registered account. A guest capability alone is not host authority.
- Queue mutations are atomic and revisioned; stale writes are rejected with the current state rather than silently
  overwritten.
- No secrets, raw provider tokens, personal histories or credentials are logged or committed.
- Sensitive state in PostgreSQL (session tokens, invite capabilities, host keys, provider refresh tokens) is stored
  hashed or encrypted so a database read does not directly grant access.

## 🚦 Pre-implementation gates

### 🔎 Prior-art and reuse check

- **Existing functions/modules/services reused:**
  - `shared/src/index.ts` — existing Zod contracts; extended additively for persistent membership, invitation
    lifecycle, revision conflict responses and account/session shapes where needed.
  - `api/src/auth.ts` — existing Spotify PKCE registration, state cookie, session cookie, token refresh and logout;
    refactored behind persistent repositories while preserving HTTP behaviour.
  - `api/src/api.ts` — existing room service, host/guest capabilities, listening connection map and recommendation
    route; in-memory maps replaced by repositories and services without changing route contracts unnecessarily.
  - `api/src/providers/index.ts`, `api/src/dj/index.ts`, `api/src/dj/openrouter.ts` — existing provider policy,
    catalogue, fair rotation and OpenRouter pipeline reused unchanged.
  - `api/src/http.ts` — existing server adapter reused for static/API serving and test harnesses.
  - `compose.yaml` and `Dockerfile` — existing PostgreSQL container, named volume, healthcheck and app image extended
    with migration/startup configuration and database connectivity.
  - `ui/app/page.tsx`, `ui/app/player.ts`, `ui/app/style.css` — existing welcome, listen room, invite link, guest
    request and Web Audio synth player extended for persistence, revocation, reconnect and mobile states.
  - `docs/decisions/0001-postgresql-container-persistence.md` — accepted PostgreSQL container decision reused.
- **Existing abstractions/patterns extended:** Zod contracts at API boundaries; `createAuth`/`createApi` factory
  pattern with injected fetcher/clock/OpenRouter options; provider policy boundaries; host/guest token model;
  queue revision counter; Docker Compose service layout; planning/status/emoji documentation conventions.
- **New abstractions introduced (justification):**
  - Database connection module and migration configuration — in-memory Maps cannot persist, transact or enforce
    uniqueness/atomicity across restarts and concurrent requests; `DATABASE_MIGRATIONS.md` requires an ORM/data-access
    layer and versioned reversible migrations.
  - Repository/service layer modules (accounts, sessions, rooms, invitations, queue, listening connections) — keeps
    route handlers to auth, validation and response mapping per `CODE_REVIEW.md` service-layer discipline and avoids
    raw SQL in handlers.
  - Token storage helper (hash for capabilities/sessions; authenticated encryption for provider refresh tokens) —
    protects credentials at rest beyond in-memory prototype.
  - Revisioned/transactional queue mutation service — needed for race-safe concurrent requests and stale-revision
    rejection.
  - Invitation lifecycle model (issue/expire/revoke/regenerate) — current URL-fragment capability has no revocation
    or server-side membership record.
- **Proposed ORM choice (requires approval):** Knex with the `pg` driver, both listed in `DATABASE_MIGRATIONS.md`,
  with reversible up/down migrations and parameterised queries. It fits the existing ESM/Node 24 runtime without
  generated-client and native-engine steps that complicate the Alpine/read-only container. Confirm before MU1 starts;
  Prisma, TypeORM or Sequelize remain alternatives if preferred.
- **Cross-surface equivalents checked (API, UI, shared, tests):** yes. Contracts stay shared; persistence and business
  rules stay API-only; UI consumes API responses and displays errors/states. Tests cover repository, service, API
  authorisation/scope leak and browser flows.
- **Shared/canonical logic:** validation schemas in `shared/`; authorisation, membership, queue and migration logic
  only in `api/`; UI does not replicate permission or revision rules.

### 🛡️ Threat model

- **Assets at risk:**
  - Account identities and profile metadata linked to Spotify.
  - Spotify access/refresh tokens and session cookies.
  - Session keys, invite capability tokens, host keys and membership records.
  - Party queue/history, listening connections and AI-sharing consent.
  - PostgreSQL credentials (`DATABASE_URL`/`POSTGRES_*`), encryption key for token-at-rest protection.
  - Persistent database volume and future AWS ECS persistent volume/backups.
  - OpenRouter key and model prompts/evidence (unchanged from Phase 1).
- **Trust boundaries crossed:**
  - Browser ↔ Encore API (untrusted input, cookies, invite fragments, concurrent requests).
  - Encore API ↔ PostgreSQL (SQL surface, connection credentials, transactions, migrations).
  - Encore API ↔ Spotify/ListenBrainz/OpenRouter (existing provider boundaries preserved).
  - Container ↔ named persistent volume; future ECS ↔ persistent volume (Phase 4).
  - Migration process ↔ database (schema and seed changes).
- **New attack surfaces introduced:**
  - Network-reachable PostgreSQL container (loopback published in Compose) and database credentials in `.env`.
  - SQL injection through ORM queries/raw fragments if misused.
  - Sensitive token storage in DB (sessions, invites, host keys, refresh tokens).
  - Session persistence and revocation/session-fixation edges after restart.
  - Invitation sharing/leakage, revocation gaps and host authority recovery after reload.
  - Concurrent request races, duplicate rewards, stale revision overwrites and replay.
  - Account deletion/disconnect leaving orphaned personal data or live sessions.
  - Migration execution on startup or CI and rollback paths.
- **Mitigations (mapped to `SECURITY_BY_DEFAULT.md` controls):**
  - **Input validation:** existing strict Zod schemas plus new schemas for invitation/revision/delete requests;
    JSON content-type and 4 KiB body limit; parameterised queries only; no raw SQL in route handlers.
  - **Authentication and authorisation:** existing Spotify PKCE and HttpOnly session cookies; persistent sessions
    stored hashed with expiry and revocation; host actions require owner account plus timing-safe host-key check;
    guest access requires registered account plus valid unrevoked invitation; 401/403/404 distinctions preserved;
    positive, negative and scope-leak tests required. Logout and invite revocation invalidate persisted state.
  - **Least privilege:** database role for the app limited to required schema/table operations (no superuser or
    `ALL`); Postgres published on loopback only; migrations run with a controlled role/path; secrets from environment
    only; `.env` ignored and `.env.example` placeholders only; encryption key kept server-side and refused if missing
    or placeholder in non-test modes.
  - **Secrets and data at rest:** session tokens, invite capabilities and host keys stored hashed; provider refresh
    tokens encrypted with authenticated encryption (for example AES-256-GCM with a server-side key); no tokens in
    logs or responses; account/listening disconnect records removed on request; deletion cascades scoped to owner.
  - **Concurrency and integrity:** transactions and atomic upserts/conditional updates; optimistic queue revision
    checks inside transactions; unique constraints for membership, duplicate requests and active invitation invariants;
    explicit foreign keys with `ON DELETE` behaviour; idempotent/ordered reversible migrations; migration tests on
    empty and existing databases per `DATABASE_MIGRATIONS.md`.
  - **Prompt and provider boundaries:** unchanged Phase 1 controls; ListenBrainz consent persisted and checked
    before evidence is fetched or sent; Spotify content never sent to the model.
  - **Container and supply chain:** app container remains read-only rootfs with tmpfs `/tmp`; Postgres data on a named
    volume; lockfile pins dependencies; known `zod` advisory tracked for remediation; `.dockerignore` excludes
    `.env*`; database backups/retention and ECS volume design remain Phase 4.
  - **Observability hygiene:** errors returned to clients are generic (no SQL/stack traces); logs exclude tokens,
    prompts with personal history and credentials.
- **Explicitly out of scope:** Terraform/IAM/OIDC/ECS persistent-volume implementation, production DDL/DML,
  cross-region replication, point-in-time recovery, multi-region DR, payment/commerce and real commercial audio rights.

### 🧭 Consistency and codebase conformity

- Extends the existing monorepo layout, TypeScript strict settings, Zod schemas, compact API style and Australian/UK
  English documentation.
- Route handlers remain thin; business rules move into API services/repositories without changing public behaviour
  except additive persistence/revocation/revision error contracts.
- Existing Phase 1 evidence and limitations are preserved; Phase 2 builds on the Phase 1 branch/merge-unit policy
  once decided.

## ⚖️ Rule conflicts requiring a human decision

The conflicts raised in the Phase 1 plan remain open and also affect Phase 2:

1. **Branch/PR granularity — merge units vs phases.**
   - Conflict: `DEVELOPMENT_PROCESS.md`/`PLANNING.md` require one branch and PR per merge unit; repository
     `AGENTS.md` and parent `encore.md` specify one branch/PR per phase (`plan/encore/phase-2-party`).
   - Proposed resolution: adopt one branch/PR per merge unit (naming
     `plan/encore/p2-<merge-unit-id>-<description>`), cut each from latest `main` after its predecessor merges,
     update `AGENTS.md`/`encore.md`, and split Phase 1/Phase 2 staging accordingly. Requires explicit human approval.
2. **CI gates and migration CI check vs Phase 4 CI/CD.**
   - Conflict: `CI_GATES.md` requires security/hygiene gates and `DATABASE_MIGRATIONS.md` DoD requires CI to run
     migrations on a clean and existing database, while the parent plan defers GitHub Actions/CD to Phase 4.
   - Proposed resolution: add local migration/check scripts in Phase 2 and either wire minimal CI gates now or
     record a README exception with owner and expiry per `CI_GATES.md`. Requires explicit human approval.
3. **Phase sequencing dependency.**
   - Conflict: Phase 2 requires Phase 1 to be complete/merged; Phase 1's detailed plan is still pending approval and
     its merge units are not merged. Prep may proceed, implementation may not.
   - Proposed resolution: hold Phase 2 implementation at `🔵 Not Started` until Phase 1 merge units are merged and
     this plan is approved. Requires explicit confirmation.

## 🧩 Merge units

Execution order: **MU1 → MU2 → MU3 → MU4 → MU5 → MU6**. Each merge unit is a serial dependency of the next unless
the approved plan records parallel work explicitly. All merge units are `📝 Pending Approval` and must not begin
until Phase 1 is complete and this plan is approved.

### 📝 🗄️ MU1 · PostgreSQL persistence foundation, ORM and migrations

- **Status:** 📝 Pending Approval
- **Scope:** Add the chosen ORM/pg driver dependencies; database connection pool and configuration; migration
  configuration and directory; initial versioned schema for accounts, sessions, listening connections/consent,
  rooms, memberships, invitations, queue entries and revisions; migration/rollback scripts; local bootstrap and
  Docker startup wiring; clean and existing database checks; graceful shutdown; generic health readiness.
- **Steps:**
  - Confirm ORM choice (proposed Knex + `pg`) and schema design for accounts, sessions, listening connections,
    rooms, memberships, invitations, queue entries and queue revisions — 📝 Pending Approval.
  - Add `DATABASE_URL`/DB configuration to `.env.example` and Compose (loopback/local credentials only), plus a
    migration command and local bootstrap (`create/migrate` documented) — 📝 Pending Approval.
  - Create initial reversible/idempotent migration(s) with explicit foreign keys, `ON DELETE` behaviour, unique
    constraints and indexes matching invariants (active membership, deduplicated requests, invitation expiry/revocation)
    — 📝 Pending Approval.
  - Wire migration/connection checks into Docker/local scripts and tests for running on empty and existing databases —
    📝 Pending Approval.
  - Add repository/data-access layer with parameterised queries and transaction helper; no raw SQL in route handlers —
    📝 Pending Approval.
- **Acceptance criteria:** migrations run cleanly on an empty database and on an existing database, roll back or have
  documented rollback path, and are ordered in version control; app starts only with valid DB configuration; connection
  pool closes gracefully; schema enforces the stated invariants; no application data access bypasses the data-access layer;
  local Docker path remains the primary run path.
- **Required validation:** migration up/down on clean and existing Postgres, repository unit/integration tests, schema
  constraint tests, `npm run typecheck`, Docker Compose startup/smoke check, migration check command.
- **Dependencies:** Phase 1 complete; Phase 2 approval; ORM decision.

### 📝 👤 MU2 · Persistent accounts, sessions, listening consent and account controls

- **Status:** 📝 Pending Approval
- **Scope:** Persist Encore accounts linked to Spotify identity, sessions (hashed tokens with expiry/revocation), Spotify
  refresh tokens protected at rest, and ListenBrainz connection/consent records. Preserve Phase 1 auth routes and cookie
  behaviour while replacing in-memory maps. Add account deletion, disconnect and session revocation controls.
- **Steps:**
  - Implement account/session/listening-connection repositories and token hash/encryption helper with key validation —
    📝 Pending Approval.
  - Refactor `api/src/auth.ts` to use persistent repositories while preserving PKCE, state cookie, session cookie,
    refresh and logout behaviour — 📝 Pending Approval.
  - Refactor listening connection routes and recommendation consent checks to read persisted consent and enforce
    disconnect/deletion immediately — 📝 Pending Approval.
  - Add positive, negative and scope-leak tests for two accounts against real database state: sessions, listening
    connections, party ownership; logout/revocation invalidates persisted sessions; deletion removes/retains the right
    records per design — 📝 Pending Approval.
- **Acceptance criteria:** sign-in/session survives API restart; logout and account deletion revoke access immediately;
  tokens/capabilities are never stored in plaintext where specified; refresh tokens are encrypted and never exposed to the
  browser or logs; ListenBrainz consent survives restart and disconnect stops evidence use; account isolation tests pass.
- **Required validation:** auth/repository integration tests, session persistence across restart, token storage inspection
  (no plaintext secrets), authorisation/scope-leak tests, `npm run typecheck`.
- **Dependencies:** MU1.

### 📝 🏠 MU3 · Persistent rooms, membership, invitations and revocation

- **Status:** 📝 Pending Approval
- **Scope:** Persist rooms, owner/member relationships, invitation lifecycle (issue, list/status where exposed, expire, revoke,
  regenerate, close-party invalidation), current track/DJ, queue and revision. Replace in-memory room map while preserving
  existing party endpoints. Host authority is recoverable after reload through the owner account; invited guests redeem
  invitations into persisted membership tied to their Encore account.
- **Steps:**
  - Implement room/membership/invitation repositories and room service using transactions and expiry checks — 📝 Pending Approval.
  - Add invitation revocation/regeneration endpoints and host key/membership recovery after reload without exposing secrets
    in URLs sent to servers — 📝 Pending Approval.
  - Replace in-memory rooms in `api/src/api.ts` with service calls; preserve existing status codes and add explicit
    revoked/expired/closed responses — 📝 Pending Approval.
  - Add API/service tests: create/read/current/close, host-only actions, guest join/membership, invitation expiry, revocation,
    regeneration, closed-room invalidation, room cap and TTL cleanup, cross-account scope leaks — 📝 Pending Approval.
- **Acceptance criteria:** rooms, memberships and invitations persist across restart; revoked/expired invitations are
  rejected; host can recover authority after reload through their account session; non-owner accounts cannot perform host
  actions or read another account's private data; TTL/cap and close behaviour match or improve Phase 1 guarantees; existing
  endpoints remain contract-compatible or additive.
- **Required validation:** repository/service/API integration tests against Postgres, restart persistence test, invitation
  revocation/expiry tests, authorisation/scope-leak tests, `npm run typecheck`.
- **Dependencies:** MU1, MU2.

### 📝 🔄 MU4 · Atomic queue revisions and concurrent request handling

- **Status:** 📝 Pending Approval
- **Scope:** Race-safe queue operations: guest requests, duplicate/current-track suppression under concurrency, host current
  track/DJ updates, revision increments, stale-revision rejection with current state, transactional consistency and
  membership/duplicate-vote checks where applicable. Preserve deterministic fallback and recommendation inputs based on
  current persisted state.
- **Steps:**
  - Define additive revision/conflict contract in `shared/` (for example request payload revision and `409` current-state
    response) without breaking existing clients — 📝 Pending Approval.
  - Implement transactional queue mutations with row locking/conditional updates and unique constraints for duplicate
    requests — 📝 Pending Approval.
  - Update recommendation route to read persisted state and fall back when revision changes mid-inference — 📝 Pending Approval.
  - Add concurrency tests (parallel duplicate requests, parallel current updates, stale revision), expiry/closed-room
    checks and regression tests for Phase 1 recommendation fallback — 📝 Pending Approval.
- **Acceptance criteria:** concurrent duplicate requests create one queue entry; current track cannot be re-requested;
  revision increments only on committed state changes; stale writes return a clear conflict with current state and do not
  overwrite newer changes; recommendation output never applies stale revision; tests deterministically simulate races.
- **Required validation:** transaction/concurrency integration tests against Postgres, API stale-revision tests,
  property-style/edge-case tests for duplicate and current requests, `npm run typecheck`.
- **Dependencies:** MU3.

### 📝 📱 MU5 · Host and guest browser experience for persistent parties

- **Status:** 📝 Pending Approval
- **Scope:** UI for persisted membership/host recovery after reload, invitation revocation and closed/expired states, stale
  revision conflict handling, reconnect and playback checks, and mobile-sized responsive flows. Keep Concerts and Merch
  visible stubs, sample-listening party labelling, listening tab/consent UI and DJ recommendation presentation.
- **Steps:**
  - Update signed-in room UI to recover host authority from account session after reload, show/revoke/regenerate invite
    links, and display revoked/expired/closed states clearly — 📝 Pending Approval.
  - Handle revision conflicts by refreshing current party state and messaging the user; preserve optimistic UI only where
    safe — 📝 Pending Approval.
  - Verify host playback (play/stop/next/track selection) and reconnect behaviour across reload/restart; guests refresh
    current state via existing polling and never play audio — 📝 Pending Approval.
  - Add mobile-responsive and accessibility checks for host/guest flows; keep stubs, privacy copy and sample vs connected
    labels — 📝 Pending Approval.
  - Add Playwright browser tests with separate host and guest contexts and mobile viewport, including forbidden host actions,
    duplicate requests, expiry, stale revision, reconnect and playback checks — 📝 Pending Approval.
- **Acceptance criteria:** host reloads recover authority; guests cannot invoke host actions; revoked/expired invitations
  show clear states and block access; stale revision updates are handled without silent overwrite; host playback state and
  reconnect work in browser; guest mobile flow works in a separate context; existing stubs and accessible controls remain.
- **Required validation:** Playwright two-context/mobile tests, manual responsive/accessibility check, `npm run build`.
- **Dependencies:** MU2, MU3, MU4.

### 📝 📋 MU6 · Verification, documentation and Phase 2 evidence record

- **Status:** 📝 Pending Approval
- **Scope:** Full verification of migrations, tests, Docker/Postgres persistence and browser journeys; update README setup,
  architecture, environment variables, migration commands, data retention/deletion behaviour and limitations; update parent
  plan completion record/evidence and log any deviations.
- **Steps:**
  - Run `npm ci`, typecheck, tests, build, format check, Docker Compose smoke, migration checks on empty/existing DB and
    restart persistence checks; record exact results and failures — 📝 Pending Approval.
  - Update README and docs with verified local commands, DB/migration/backup limitations, token storage design, data
    deletion/disconnect behaviour and Phase 2 scope/evidence — 📝 Pending Approval.
  - Record Phase 2 evidence in this plan and parent `encore.md`; confirm no push/deploy without authorisation — 📝 Pending Approval.
- **Acceptance criteria:** all Phase 2 evidence below is recorded as verified or blocked with reason; commands actually run;
  docs match verified state; phase status/completion record updated accurately; no secrets tracked or logged.
- **Required validation:** full command set above plus two-browser mobile Playwright run; report working path, changed files,
  checks, failures and next decision.
- **Dependencies:** MU1–MU5.

## 📊 Verification matrix (parent plan evidence)

| Evidence required (parent plan)                   | Merge unit    | Current state                                         |
| ------------------------------------------------- | ------------- | ----------------------------------------------------- |
| Two-browser mobile flow                           | MU5, MU6      | 📝 Pending Approval; ⛔ Blocked on Phase 1 completion |
| Forbidden host actions                            | MU3, MU5      | 📝 Pending Approval; ⛔ Blocked on Phase 1 completion |
| Duplicate requests                                | MU4           | 📝 Pending Approval; ⛔ Blocked on Phase 1 completion |
| Invitation expiry and revocation                  | MU3, MU5      | 📝 Pending Approval; ⛔ Blocked on Phase 1 completion |
| Stale revision handling                           | MU4, MU5      | 📝 Pending Approval; ⛔ Blocked on Phase 1 completion |
| Reconnect after reload/restart                    | MU2, MU3, MU5 | 📝 Pending Approval; ⛔ Blocked on Phase 1 completion |
| Playback checks                                   | MU5           | 📝 Pending Approval; ⛔ Blocked on Phase 1 completion |
| PostgreSQL persistence across restart             | MU1–MU3       | 📝 Pending Approval; ⛔ Blocked on Phase 1 completion |
| Migrations on clean and existing DB with rollback | MU1, MU6      | 📝 Pending Approval; ⛔ Blocked on Phase 1 completion |
| Account isolation and delete/disconnect controls  | MU2           | 📝 Pending Approval; ⛔ Blocked on Phase 1 completion |
| Concerts and Merch stubs preserved                | MU5           | 📝 Pending Approval; ⛔ Blocked on Phase 1 completion |

## ⚠️ Risks and unresolved decisions

- **Phase 1 incomplete:** Phase 1 plan is pending approval and merge units are not merged; Phase 2 cannot begin until
  Phase 1 completes per parent plan sequencing.
- **ORM choice:** Knex + `pg` proposed; confirm before MU1. Migration ergonomics, transaction support and test database
  isolation depend on the choice.
- **Token-at-rest key management:** needs a local-safe `TOKEN_ENCRYPTION_KEY`/secret handling design and documentation;
  production secret backend is Phase 4.
- **Database credentials and role:** local Compose credentials exist; app least-privilege role and migration role
  separation need design and tests.
- **Test database isolation:** decide between isolated schema/transaction per test or a dedicated test container; avoid
  polluting local development data.
- **Persistence scope of listening connections:** decide whether Phase 2 persists ListenBrainz consent/connection and
  deletion controls fully or keeps connection ephemeral; privacy rules favour persistence with deletion support.
- **Data retention/deletion:** account deletion and party expiry cleanup need an explicit retention/cascade policy.
- **Single persistent Postgres instance:** single-volume deployment constrains availability/scaling; ECS volume mechanism,
  backups, restore and retention remain Phase 4 review.
- **Polling vs WebSockets:** Phase 2 retains polling unless separately approved; reconnect/latency limits should be recorded.
- **Rule conflicts:** branch/PR granularity, CI/migration gates timing and Phase sequencing above require explicit human
  decisions.
- **Known Phase 1 gaps:** real connected model run and Spotify access-limit verification remain outstanding; `zod` advisory
  tracked; format state must be clean before Phase 2 begins.

## 📝 Deviations

Not applicable; plan not yet approved.
