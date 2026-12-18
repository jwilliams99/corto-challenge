# 🎵 Encore phase 4 user profile and custom DJs plan

Created: 2026-12-18 15:55 Australia/Sydney
Completed: Not completed
Approved by: Pending — explicit human approval required
Approved date: Pending
Mirrors: None

This document breaks Phase 4 of [`encore.md`](encore.md) into bounded merge units,
acceptance criteria and required validation. It is **preparation only** and does not
authorise implementation. Where this document and the parent plan differ, the parent plan
is authoritative until the deviation process reconciles them.

## 🔵 Phase status

🔵 Not Started

Phase 4 follows the merged completion of Phase 3 ([`encore_phase_3_room_queue_persistence.md`](encore_phase_3_room_queue_persistence.md)).
It is prepared here for review and explicit human approval; no Phase 4 implementation may begin until this plan
is approved with its pre-implementation gates confirmed.

## 🎯 Outcome

Rich user musical profiling and personalised custom DJs with a hard constraint of maximum 3 DJs per account:

- **User Musical Profiles**: Synthesised taste fingerprint (top genre affinities, tempo/energy preferences, discovery posture)
  derived from permitted listening data and persisted in PostgreSQL.
- **Custom DJs with Personality Prompts**: Users can create their own AI DJs with custom names, style affinities,
  and personality instructions that influence tone, commentary, and song curation.
- **Enforced Maximum of 3 DJs**: A strict database-level constraint and API validation rule ensuring no user can
  exceed 3 active DJs.
- **DJ & Profile Management UI**: Dedicated in-app interface allowing listeners to view their musical fingerprint,
  manage their 3 DJs, and select which DJ hosts their party room.

## 📦 Scope and non-goals

**In scope (Phase 4):**

- Reversible migration `0003_profiles_custom_djs.ts` creating `user_profiles` and `custom_djs` tables.
- Database constraint / trigger enforcing `count(*) <= 3` custom DJs per account ID.
- Schema definitions in `shared/src/index.ts` for `UserProfile`, `CustomDj`, and `CreateDjInput`.
- Endpoints: `GET /api/profile`, `GET /api/djs`, `POST /api/djs`, `PUT /api/djs/:id`, `DELETE /api/djs/:id`.
- Dynamic integration of custom DJ personality prompts into DJ selection logic.
- UI tabs/modals for viewing musical profile and managing up to 3 custom DJs.

**Out of scope:**

- Live multi-turn conversational chat drawer (Phase 5).
- Cloud deployment and CI/CD (Phase 6).

## 📜 Preserved contracts and invariants

- A user can never have more than 3 active DJs (hard database and Zod constraint).
- Custom DJ prompts cannot alter permissions, access restricted data, or bypass candidate bounds.
- Spotify listening data remains display-only and is never ingested into profile generation models.
- Pre-existing default presets (Roxy, Luna, Frankie) remain available as baseline templates.

## 🧩 Merge units

Execution order: **MU1 → MU2 → MU3 → MU4**.

### 📝 🗄️ MU1 · Profile and custom DJ schema migration (Max 3 DJs)

- **Status:** 📝 Pending Approval
- **Scope:** Create reversible migration for `user_profiles` and `custom_djs` with foreign keys, uniqueness constraints,
  and a database-level enforcement check guaranteeing a maximum of 3 DJs per account.
- **Acceptance criteria:** Migration runs up/down cleanly; attempting to insert a 4th DJ fails with a database constraint error.
- **Required validation:** Migration test and constraint failure test against PostgreSQL.

### 📝 👤 MU2 · Profile generation & DJ management API

- **Status:** 📝 Pending Approval
- **Scope:** Implement `ProfileRepository` and `DjRepository`; add CRUD endpoints for managing custom DJs;
  validate all inputs with Zod schemas enforcing the 3-DJ cap.
- **Acceptance criteria:** User can create up to 3 custom DJs; attempting a 4th returns 400 with a clear limit message;
  custom DJ personality prompts are stored securely.
- **Required validation:** API unit and integration tests in `api/src/api.test.ts`.

### 📝 🧠 MU3 · Prompt integration and curation influence

- **Status:** 📝 Pending Approval
- **Scope:** Extend `recommendNext` to accept custom DJ personality prompts and brief instructions; validate candidate bounds
  and fallback determinism.
- **Acceptance criteria:** Custom personality prompt shapes the selection rationale without overriding candidate boundaries
  or leaking prompts.
- **Required validation:** DJ unit tests in `api/src/dj/dj.test.ts`.

### 📝 🖥️ MU4 · Profile & DJ management UI

- **Status:** 📝 Pending Approval
- **Scope:** Add UI screens for viewing user taste fingerprint, listing active DJs (with a 3-slot indicator), and
  creating/editing custom DJ prompts.
- **Acceptance criteria:** User can view their profile, edit their DJs, and select any of their 3 DJs to host a room.
- **Required validation:** Component tests and Playwright browser journey check.

## 📊 Verification matrix

| Evidence required                           | Merge unit | Current state       |
| ------------------------------------------- | ---------- | ------------------- |
| Max 3 DJs database constraint enforcement   | MU1        | 📝 Pending Approval |
| Profile & DJ CRUD endpoints with validation | MU2        | 📝 Pending Approval |
| Custom DJ personality prompt curation test  | MU3        | 📝 Pending Approval |
| Profile & DJ management UI flow             | MU4        | 📝 Pending Approval |

## ⚠️ Risks and unresolved decisions

- **Prompt injection in custom DJ prompts:** Mitigated by treating custom prompt text as untrusted data within the system prompt boundary.

## 📝 Deviations

None recorded.
