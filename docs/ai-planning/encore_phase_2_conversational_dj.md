# 🎵 Encore phase 2 conversational AI DJ and persistence plan

Created: 2026-12-18 15:45 Australia/Sydney
Completed: Not completed
Approved by: Pending — explicit human approval required
Approved date: Pending
Mirrors: None

This document breaks Phase 2 of [`encore.md`](encore.md) into bounded merge units,
acceptance criteria and required validation. It is **preparation only** and does not
authorise implementation. Where this document and the parent plan differ, the parent plan
is authoritative until the deviation process reconciles them.

## 🔵 Phase status

🔵 Not Started

Phase 2 follows the merged completion of Phase 1 ([`encore_phase_1_foundation.md`](encore_phase_1_foundation.md)).
It is prepared here for review and explicit human approval; no Phase 2 implementation may begin until this plan
is approved with its pre-implementation gates confirmed.

## 🎯 Outcome

An interactive, live conversational AI DJ for Encore backed by persistent state and user preferences,
directly hitting the take-home challenge's core evaluation criteria:

- **Interactive Live DJ Chat**: The DJ is a live, conversational participant in the room. Hosts and guests
  can chat with the DJ in natural language to give instructions ("bring more energy", "transition towards heavier
  tracks without alienating pop listeners"), ask questions ("why did you choose this song?"), and request suggestions.
- **Dynamic Music Adaptation**: The DJ dynamically adapts music choices, proposes setlist running orders, and discovers
  unexpected musical connections (e.g. Kelly Clarkson's _Since U Been Gone_ vs A Day to Remember's cover) from
  connected listening data.
- **Persistent State & User Preferences**: In accordance with `DATABASE_MIGRATIONS.md`, PostgreSQL stores accounts,
  sessions, room states, DJ conversation history, user musical preferences, and queue revisions through an ORM/data-access
  layer with versioned, reversible migrations.
- **Evaluator Demo Mode**: A frictionless one-click reviewer entry path bypassing Spotify Developer Mode allowlist limits
  with preloaded listener personas (Jason & Sarah).
- **Benchmarked Latency**: Server-side monotonic clock timing (`performance.now()`) measuring the slowest API call
  (OpenRouter conversational roundtrip), with exact figures and methodology documented in `README.md`.
- **Take-Home Rubric Fulfillment**: 1/5/20-day roadmap, architecture diagram, and evaluator demo instructions in `README.md`.

## 📦 Scope and non-goals

**In scope (Phase 2):**

- **PostgreSQL Persistence & Migrations (`DATABASE_MIGRATIONS.md`)**:
  - Knex with `pg` driver and versioned, reversible up/down migrations.
  - Tables: `accounts`, `sessions`, `listening_connections`, `user_preferences`, `rooms`, `dj_messages`, and `queue_items`.
  - Migration commands, clean/existing database verification, and transaction helpers.
- **Interactive DJ Conversational Engine (`api/src/dj/`)**:
  - Conversational OpenRouter endpoint (`POST /api/party/dj/chat`).
  - Distinct DJ personalities (Roxy, Luna, Frankie) that retain persona and humour while processing natural language instructions.
  - Structured action handling: DJ can recommend a track, explain a connection, adapt the queue, or propose a transition.
  - Candidate bounds and strict validation: track suggestions must exist in the playable catalogue, and factual claims
    must cite verified listening evidence IDs.
  - Deterministic fair-rotation fallback on timeout, model error, or malformed JSON.
- **User Preferences & Dynamic Adaptation**:
  - Persistent user preference tags (favourite genres, tempo affinity, energy level).
  - Adaptation of DJ selection logic taking into account active user preferences and room conversation context.
- **Live Chat UI in the Listening Room (`ui/app/`)**:
  - Slide-out / integrated DJ chat panel with live message stream and prompt input.
  - Interactive DJ action cards ("Queue proposed track", "View musical connection").
  - User preference selector panel.
- **Evaluator Demo Mode**:
  - Seeded evaluator session with preloaded preferences and chat history.
- **Performance Instrumentation**:
  - Monotonic timing (`performance.now()`) on DJ chat and recommendation routes with `Server-Timing` headers.
  - Latency benchmark script and documented slowest API response in `README.md`.
- **Documentation**:
  - 1/5/20-day enhancement roadmap and architecture diagram in `README.md`.
- **Unit, Integration & Browser Tests**:
  - Tests covering migrations, repository persistence, DJ conversational turns, preference persistence, and browser chat interaction.

**Out of scope (deferred to Phase 3/4 or excluded):**

- Multi-region database clustering or AWS RDS managed provisioning (Phase 4).
- Synchronised multi-device Web Audio streaming, commercial audio licensing, ticketing, or commerce.
- Live public cloud hosting (Railway/Vercel) and GitHub Actions CI/CD workflows (Phase 3).

## 📜 Preserved contracts and invariants

- Spotify data remains strictly display-only and is never sent to the model.
- Model inputs use only consented ListenBrainz evidence, user preferences, or curated demo personas.
- All model-proposed tracks must be validated against the playable catalogue before queueing.
- Model output cannot alter user permissions or bypass host authority; queueing still requires host confirmation or host key.
- Audio playback remains browser-synthesised original loops; no commercial audio is served.
- Existing preview contracts (`coming_soon` stubs for Concerts and Merch) are preserved unchanged.
- Reversible migrations: every schema change must have an explicit, tested down migration.

## 🚦 Pre-implementation gates

### 🔎 Prior-art and reuse check

- **Existing modules reused:**
  - `shared/src/index.ts` — extended additively with schemas for `DjChatMessage`, `UserPreferences`, and `DjAction`.
  - `api/src/auth.ts` — refactored to persist sessions and accounts in PostgreSQL while preserving PKCE and cookie behaviour.
  - `api/src/api.ts` — in-memory rooms and listening maps replaced by persistent repository services.
  - `api/src/dj/index.ts` — presets and fair rotation reused as the baseline and fallback.
  - `api/src/dj/openrouter.ts` — extended into conversational chat with message history and structured action parsing.
  - `compose.yaml` — existing `postgres` container and `postgres-data` volume reused for migrations and persistence.
  - `api/src/test-utils.ts` — reused for mock responses.
- **New abstractions introduced (justification):**
  - Knex database connection and migration runner (`api/src/db/`) — required by `DATABASE_MIGRATIONS.md` for schema versioning.
  - Repository layer (`api/src/repositories/`) — isolates SQL queries from route handlers per `CODE_REVIEW.md` service-layer discipline.
  - Conversational DJ engine (`api/src/dj/chat.ts`) — manages chat context, personality prompts, and tool/action parsing.
  - Latency instrumentation helper (`api/src/timing.ts`) — high-resolution monotonic timing for assignment rubric requirement.

### 🛡️ Threat model

- **Assets at risk:** Stored sessions, account data, DJ conversation history, user preferences, OpenRouter API keys.
- **Trust boundaries:**
  - Browser ↔ API (untrusted chat messages, user preferences, room actions).
  - API ↔ PostgreSQL (SQL injection, credential exposure).
  - API ↔ OpenRouter (prompt injection via user chat input or track metadata).
- **Mitigations:**
  - Parameterised queries via Knex; no raw SQL concatenation.
  - Strict Zod validation on all chat messages (length limits, content sanitisation).
  - System prompt enforces prompt boundary: user chat input and song metadata are treated as untrusted data; model cannot override permissions.
  - Rate limiting / cooldown on conversational chat endpoints to prevent OpenRouter budget exhaustion.
  - Generic error messages for database failures (no SQL errors or internal schema details leaked).

### 🧭 Consistency and codebase conformity

- Adheres to repository conventions: strict TypeScript, Zod validation at boundaries, Australian/UK English, and TDD red-first `[tdd-red]` commits.

## 🧩 Merge units

Execution order: **MU1 → MU2 → MU3 → MU4 → MU5 → MU6**.

### 📝 🗄️ MU1 · PostgreSQL persistence foundation, ORM & migrations

- **Status:** 📝 Pending Approval
- **Scope:** Configure Knex with `pg` driver; create reversible up/down migrations for `accounts`, `sessions`,
  `listening_connections`, `user_preferences`, `rooms`, `dj_messages`, and `queue_items`; implement repository layer
  with parameterised queries; add clean and existing DB migration tests.
- **Acceptance criteria:** Migrations run cleanly on an empty database and existing database, roll back cleanly,
  and enforce referential integrity and unique constraints; app connects to PostgreSQL via Compose.
- **Required validation:** Migration tests (`migrate:latest`, `migrate:rollback`), repository integration tests against
  PostgreSQL, `npm run typecheck`.

### 📝 👤 MU2 · Persistent accounts, sessions & user preferences

- **Status:** 📝 Pending Approval
- **Scope:** Persist Encore accounts, sessions, and musical preferences (`genreAffinities`, `energyPreference`, `tempoPreference`);
  refactor `api/src/auth.ts` to use persistent repositories; add endpoints for saving and retrieving user preferences;
  add Evaluator Demo Mode session creation.
- **Acceptance criteria:** Sessions and user preferences survive server restart; logout revokes persisted session;
  evaluators can sign in via demo mode and see preloaded preferences; positive, negative and scope-leak tests pass.
- **Required validation:** Auth and preference integration tests against PostgreSQL, restart persistence test.

### 📝 💬 MU3 · Live conversational AI DJ engine

- **Status:** 📝 Pending Approval
- **Scope:** Implement `POST /api/party/dj/chat` using OpenRouter with conversational message history, personality prompts
  (Roxy, Luna, Frankie), and structured action parsing (`queue_track`, `suggest_playlist`, `explain_connection`).
  Include user preferences and party requests in the prompt context. Implement strict validation of candidate IDs and
  evidence citations, with deterministic fair-rotation fallback on error or timeout.
- **Acceptance criteria:** Users can send natural language instructions and receive grounded, conversational replies with
  valid actions; prompt injection cannot force out-of-catalogue tracks or bypass permissions; fallback activates on error.
- **Required validation:** DJ chat unit tests with mock LLM, prompt guardrail tests, fallback verification.

### 📝 🖥️ MU4 · Interactive DJ chat & preferences UI

- **Status:** 📝 Pending Approval
- **Scope:** Add live DJ chat drawer/panel in `ui/app/page.tsx`; render conversational message stream with typing state;
  render interactive action cards ("Queue track", "Accept suggestion"); add user preferences editor modal/panel;
  add Evaluator Demo Mode one-click button on welcome screen.
- **Acceptance criteria:** Users can chat with the DJ, view suggestions, click to queue recommended tracks, and adjust
  their saved preferences; UI functions responsively on mobile and desktop viewports.
- **Required validation:** Component tests, Playwright browser journey test covering live DJ chat and preference saving.

### 📝 ⏱️ MU5 · Monotonic latency instrumentation & slowest API measurement

- **Status:** 📝 Pending Approval
- **Scope:** Add high-resolution monotonic timing (`performance.now()`) to API routes with `Server-Timing` headers;
  add benchmarking script (`scripts/measure-latency.mjs`) measuring DJ chat roundtrip and fallback latency over sample batches;
  document measured slowest API response, methodology, and cache behaviour in `README.md`.
- **Acceptance criteria:** Script executes and reports reproducible millisecond latency figures; `README.md` documents
  the slowest API call and measurement methodology per brief requirements.
- **Required validation:** Benchmark script execution, Prettier check.

### 📝 📖 MU6 · Rubric documentation, 1/5/20 roadmap & Phase 2 verification

- **Status:** 📝 Pending Approval
- **Scope:** Complete `README.md` with:
  - 1/5/20-day enhancement roadmap.
  - Architecture diagram showing connected services, PostgreSQL persistence, and conversational AI pipeline.
  - Brief on AI prompt engineering and guardrails.
  - Evaluator Demo Mode guide.
    Run full verification suite (`npm run check` and `npm run test:e2e`), record evidence in plan, and close Phase 2.
- **Acceptance criteria:** All tests pass (unit, integration, e2e, migrations), Next.js build succeeds, and README
  fulfills every take-home prompt item.
- **Required validation:** `npm run check`, `npm run test:e2e`, Docker rebuild.

## 📊 Verification matrix

| Evidence required                                                     | Merge unit | Current state       |
| --------------------------------------------------------------------- | ---------- | ------------------- |
| PostgreSQL migrations on clean and existing DB with rollback          | MU1        | 📝 Pending Approval |
| Persistent sessions & preferences across server restart               | MU2        | 📝 Pending Approval |
| Evaluator demo mode without external credentials                      | MU2        | 📝 Pending Approval |
| Live conversational DJ chat with natural language suggestions         | MU3        | 📝 Pending Approval |
| Strict candidate validation and deterministic fallback on chat errors | MU3        | 📝 Pending Approval |
| Interactive chat UI with action cards & preference editor             | MU4        | 📝 Pending Approval |
| Monotonic API latency measurement documented in README                | MU5        | 📝 Pending Approval |
| 1/5/20-day roadmap & architecture diagram in README                   | MU6        | 📝 Pending Approval |
| Full verification suite passing (`check` + `e2e` + migrations)        | MU6        | 📝 Pending Approval |

## ⚠️ Risks and unresolved decisions

- **OpenRouter latency in live chat:** Conversational turns take 1–3s depending on model load. Bounding `max_tokens` at 300,
  using a 15s timeout, and providing instant UI typing indicators ensure an engaging user experience.
- **Inference cost / abuse:** Adding a per-user chat cooldown (e.g. at most 1 message every 2 seconds) prevents accidental
  or abusive spamming of the paid endpoint.

## 📝 Deviations

None recorded.
