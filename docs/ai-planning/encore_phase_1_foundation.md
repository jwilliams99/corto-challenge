# 🎵 Encore phase 1 foundation plan

Created: 2026-12-18 14:04 Australia/Sydney
Completed: Not completed
Approved by: Jason Williams
Approved date: 2026-12-18 14:10 Australia/Sydney
Mirrors: None

This document breaks Phase 1 of [`encore.md`](encore.md) into bounded merge units,
acceptance criteria and required validation. It inherits the outcome, decisions and
constraints of the parent plan. Where this document and the parent plan differ, the
parent plan is authoritative until the deviation process reconciles them.

## 🟡 Phase status

🟡 In Progress

The parent plan records Phase 1 as approved and in progress. Recovered prototype files,
the local Docker/Postgres environment and partial scaffolding already exist uncommitted on
`plan/encore/phase-1-foundation`. This detailed merge-unit breakdown was approved by Jason
Williams on 18 December 2026 14:10 Australia/Sydney to continue implementation on the existing
phase branch; the two rule conflicts below remain open pending decisions. Existing uncommitted
files are treated as recovered scaffolding to review, complete and split under the merge
units below.

### Gate timing note

Pre-implementation gates are filled below as of this document's creation. The parent plan's
Phase 1 approval and recovered scaffolding predate this detailed document. The two rule
conflicts below remain open pending explicit decisions.

## 🎯 Outcome

A foundation platform for Encore that:

- registers every host and invited guest through Spotify sign-in;
- presents the original browser synth catalogue with a host/guest party flow and queue revisions;
- displays recent Spotify plays as display-only data and never sends Spotify content to a model;
- connects a permitted ListenBrainz account, with explicit listener consent, to supply minimal evidence;
- calls OpenRouter server-side with bounded candidates and permitted evidence, validates the response,
  and falls back to deterministic fair rotation on any failure or stale queue;
- keeps Concerts and Merch as visible UI and API `coming_soon` stubs;
- runs locally through Docker Compose with PostgreSQL as a separate container and persistent volume.

## 📦 Scope and non-goals

**In scope (Phase 1):**

- Reviewed recovery of the prototype source and configuration into the root monorepo (`ui/`, `api/`, `shared/`, `infra/`).
- Root documentation (`README.md`, `AGENTS.md`, documentation index, ADRs), verified setup commands and limitations.
- Local Docker Compose run path with the `encore` app container and PostgreSQL container backed by a named volume.
- Spotify OAuth registration (PKCE) for hosts and guests, session lifecycle, account isolation and logout.
- Party API with invitations, host key, guest capability tokens, queue revisions, expiry and limits.
- Provider policy boundaries separating display data, AI-eligible data and playable audio.
- ListenBrainz recent-listen connection with explicit AI-sharing consent and disconnect control.
- Server-side OpenRouter DJ recommendation with strict response and evidence validation, timeout/malformed/stale fallback and deterministic fair-rotation baseline.
- Unit, integration and browser tests covering the evidence required by the parent plan, plus Docker image and container smoke checks.
- Concerts and Merch UI and API stubs.

**Out of scope (later phases or explicitly excluded):**

- Persisting accounts, sessions, rooms or listening connections in PostgreSQL; schema, ORM and migrations
  are Phase 2 work. The Phase 1 database container is infrastructure only.
- User-created DJ prompts, voice/speech and advanced party features (Phase 2/3).
- AWS, Terraform, ECS persistent-volume implementation, GitHub Actions/CD (Phase 4); no push, deploy or provisioning.
- Commercial recordings, remote synchronised playback, ticketing or commerce.

## 📜 Preserved contracts and invariants

- `concerts` and `merch` API responses keep the exact `previewSchema` shape
  `{"feature": ..., "status": "coming_soon", "items": []}`;
  UI screens stay visible with a "Coming soon" state.
- Existing shared exports (`features`, `previewSchema`, `Track`, `modes`, `DJ`, `Programme`,
  `changeSchema`, `roomSchema`) remain compatible. New schemas and the `Party.revision` field are additive.
- Every app route except `/api/health` and auth routes requires a registered Spotify-backed Encore account.
- UI never receives Spotify, OpenRouter or other provider secrets.
- Spotify listening data is display-only and never sent to OpenRouter or marked AI-eligible.
- ListenBrainz listens are used as DJ evidence only when the listener has connected an account and enabled
  `shareForAi`; otherwise the recommendation falls back to deterministic rotation.
- DJ prompts and model output cannot change permissions, access data or control playback; output is validated
  against candidate and evidence IDs and falls back on any violation.
- Existing audio remains original browser synthesised loops; no commercial recording or live stream is served.
- Queue changes increment `revision`; model output based on a stale revision is discarded in favour of fallback.
- No secrets, tokens, prompts containing personal history or credentials are committed or logged.

## 🚦 Pre-implementation gates

### 🔎 Prior-art and reuse check

- **Existing functions/modules/services reused:**
  - `shared/src/index.ts` — existing Zod contracts for previews, tracks, DJ presets, rooms and changes;
    extended additively for listening responses, evidence, connections and recommendations.
  - `api/src/auth.ts` — existing Spotify PKCE OAuth, state cookie, session cookie, token refresh and logout.
  - `api/src/api.ts` — existing in-memory room service, host/guest tokens, previews and request handling;
    extended with queue revision, listening connection and recommendation routes.
  - `api/src/dj/index.ts` — existing deterministic preset ordering (`programme`); extended with `fairRotation`.
  - `api/src/providers/index.ts` — existing sample catalogue and `isPlayable`; extended with provider policy
    boundaries and Spotify/ListenBrainz recent-reading adapters.
  - `api/src/http.ts` — HTTP adapter extracted from `api/src/server.ts` so production and browser-test
    harnesses share one static/API server implementation.
  - `ui/app/page.tsx`, `ui/app/player.ts`, `ui/app/style.css` — existing sign-in welcome, listening room,
    invite/guest flow, Concerts/Merch tabs and Web Audio synth player; extended with listening and
    recommendation UI.
  - `compose.yaml`, `Dockerfile`, `.env.example`, `.env` (local only) — existing local Docker run path;
    extended with the PostgreSQL service and named volume.
- **Existing abstractions/patterns extended:** Zod schema validation at API boundaries, `createAuth` options
  injection for fetcher/clock, `createApi` dependency options for fetcher/clock/OpenRouter, provider adapter
  functions returning typed items, conventional commit and doc structure in this repository.
- **New abstractions introduced (justification):**
  - `ProviderPolicy` / `providerPolicy` — makes display-only, AI-eligible and playable boundaries explicit in code,
    which the existing single catalogue module cannot express.
  - `api/src/dj/openrouter.ts` — isolates server-only OpenRouter request, strict response validation and fallback;
    the existing deterministic `programme` module has no model or evidence handling.
  - `ListeningConnection` map in `api/src/api.ts` — short-lived consent state until Phase 2 persistence;
    keeping it in the API app preserves the provider-policy boundary and avoids UI secrets.
  - `createEncoreServer` in `api/src/http.ts` — enables a shared test harness without duplicating static/API serving.
  - `docs/ai-planning/encore_phase_1_foundation.md` (this document) — detailed merge-unit breakdown required by
    `PLANNING.md` and `DEVELOPMENT_PROCESS.md`.
- **Cross-surface equivalents checked (API, UI, shared, tests):** yes. Shared contracts are consumed by API and UI;
  provider and DJ logic remain API-only; UI tests and API tests will be added in the merge units below.
- **Shared/canonical logic:** validation schemas live in `shared/`; provider policy lives only in
  `api/src/providers`; DJ ordering, OpenRouter handling and evidence checks live only in `api/src/dj`; UI
  mirrors none of these rules.

### 🛡️ Threat model

- **Assets at risk:**
  - Spotify OAuth access/refresh tokens and Encore session cookies.
  - Encore account identity and linkage to Spotify identity.
  - Guest invite capability tokens and host keys.
  - OpenRouter API key and model credentials.
  - Private listening histories (Spotify recent plays, ListenBrainz listens) and consent state.
  - Party state, queue and current playback metadata.
  - Local `.env`, PostgreSQL data volume and container/runtime secrets.
- **Trust boundaries crossed:**
  - Browser ↔ Encore HTTP/API (untrusted input, cookies, invite fragments).
  - Encore API ↔ Spotify Accounts/Web API (provider token/profile/recent data).
  - Encore API ↔ ListenBrainz API (public listen data, user-supplied username).
  - Encore API ↔ OpenRouter (untrusted candidate/evidence metadata and model output).
  - Local host ↔ Docker containers (loopback port publishing, `.env` injection, Postgres volume).
  - Future Phase 4 boundary: ECS ↔ persistent volume ↔ AWS; out of scope for implementation now.
- **New attack surfaces introduced:**
  - OAuth start/callback and session/logout endpoints.
  - Listening connection endpoints (`POST`/`DELETE /api/listening/listenbrainz`, `GET /api/listening/*`).
  - Host recommendation endpoint (`POST /api/party/recommendation`).
  - Outbound provider and model HTTP requests with timeouts.
  - Prompt injection and malicious metadata in candidate/evidence fields sent to OpenRouter.
  - PostgreSQL container reachable on host loopback port `127.0.0.1:5433`.
  - Static file serving and JSON body limit in the HTTP adapter.
- **Mitigations (mapped to `SECURITY_BY_DEFAULT.md` controls):**
  - **Input validation:** strict Zod schemas with length/format allow-lists (username regex, track IDs),
    `application/json` enforcement, 4 KiB request body limit, static path traversal guard, generic error messages.
  - **Authentication and authorisation:** Spotify PKCE with single-use state bound to an HttpOnly
    `SameSite=Lax` state cookie (Secure over HTTPS), HttpOnly session cookie with TTL, token refresh,
    logout invalidation, account ownership check plus timing-safe host-key comparison, 32-character guest
    capability tokens, 401 for unauthenticated requests, 404 for unavailable rooms, 403 for forbidden host actions.
    Positive, negative and scope-leak tests required.
  - **Least privilege and secrets:** OpenRouter key stays server-side in environment variables; `.env` is ignored;
    `.env.example` contains only empty placeholders; no provider tokens or model prompts logged; model receives
    only bounded candidate IDs and consented ListenBrainz evidence; Spotify content is never AI-eligible;
    disconnect control removes connection state.
  - **Prompt and output integrity:** system prompt treats metadata and evidence as untrusted data; strict JSON
    schema; candidate membership; non-empty unique evidence IDs; evidence-ID allow-list; reason length bound;
    queue revision check discards stale model output; deterministic fair-rotation fallback on any failure.
  - **Data and session integrity:** room TTL and cap, unique random tokens, queue revision increments,
    duplicate/current request suppression, `no-store` and security headers on responses.
  - **Container and supply chain:** app container read-only root filesystem with `/tmp` tmpfs; Postgres loopback
    publish only; lockfile committed with `zod` upgraded to 4.6.7 (advisory remediated); no secrets in images
    (`.dockerignore` excludes `.env*`).
- **Explicitly out of scope:** production AWS IAM/OIDC/Terraform, RDS, multi-task shared state, real commercial
  audio rights, remote synchronised playback, ticketing/commerce, observability dashboards and Phase 2 persistence
  schema/migrations.

### 🧭 Consistency and codebase conformity

- The plan extends the existing monorepo layout, TypeScript strict configuration, Zod schemas, compact API
  handlers and Australian/UK English documentation.
- Any new pattern (provider policy, OpenRouter module, HTTP server factory) is identified above with justification.
- Contract impact is additive; existing UI behaviour for the sample party, presets, invite flow and stubs is preserved.

## ⚖️ Rule conflicts requiring a human decision

Per `RULE_CONFLICT_RESOLUTION.md` the following conflicts are surfaced rather than resolved silently:

1. **Branch/PR granularity — merge units vs phases.**
   - Conflict: `DEVELOPMENT_PROCESS.md` and `PLANNING.md` require one task branch and one pull request per merge
     unit with names such as `plan/<slug>/p<phase>-<merge-unit-id>-<description>`. Repository `AGENTS.md` and
     parent `encore.md` currently specify one branch/PR per phase (`plan/encore/phase-1-foundation`).
   - Proposed resolution: adopt one branch/PR per merge unit for Phase 1, cut each from latest `main` after its
     predecessor merges, update `AGENTS.md` and `encore.md` wording accordingly, and treat the existing uncommitted
     working tree as staging to split into merge units. This requires explicit human approval.
2. **CI gates vs Phase 4 CI/CD.**
   - Conflict: `CI_GATES.md` requires automated CI gates (secrets scan, SAST, dependency audit, duplication scan,
     complexity/size budgets, test coverage and hygiene checks) for repositories with active development. The
     parent plan defers GitHub Actions and CI/CD to Phase 4.
   - Proposed resolution: add local equivalents (`format:check`, `typecheck`, tests, duplication check where
     practical) during Phase 1 and either wire minimal CI gates now or record a README exception with owner and
     expiry per `CI_GATES.md`. This requires explicit human approval.

## 🧩 Merge units

Execution order: **MU1 → MU2 → MU3 → MU4 → MU5 → MU6 → MU7**. Each merge unit is a serial dependency of the next
unless the approved plan records parallel work explicitly. The existing uncommitted working tree spans parts of
MU1–MU5 and must be reviewed, split and completed under the approved branch policy.

### 🔎 🏗️ MU1 · Repository, configuration and local container foundation

- **Status:** 🔎 Under Review — implemented and verified locally; awaiting review/merge
- **Scope:** Reviewed recovery of prototype files and dotfiles; root README, `AGENTS.md`, documentation index and
  ADRs; TypeScript/Prettier configuration and formatting; Dockerfile and Compose with app container plus PostgreSQL
  container and persistent named volume; `.env.example`; ignore rules; verified local setup commands.
- **Steps:**
  - Recover reviewed source and configuration without prototype `.git`, dependencies, build output, caches, local
    env files, credentials or Terraform state — ✅ Complete (untracked pending review/commit).
  - Root README, `AGENTS.md`, docs and ADR for PostgreSQL container persistence — ✅ Complete.
  - Docker Compose app + Postgres service with healthchecks, loopback publishing, named volume and read-only app rootfs —
    ✅ Complete locally (re-verified after code changes).
  - Formatting, typecheck, test and build scripts consistent across workspaces — ✅ Complete.
- **Acceptance criteria:** clean install, typecheck and production build pass; Docker image builds; Compose brings
  both containers to healthy; app endpoints respond; Postgres data survives container restart; documentation
  matches verified commands and limitations; `.env` is ignored and no secrets are tracked.
- **Required validation:** `npm ci`, `npm run typecheck`, `npm run build`, `docker compose build`,
  `docker compose up -d --wait`, `curl /` and `/api/health`, Postgres restart persistence check, `git check-ignore .env`.
- **Dependencies:** none.

### 🔎 📜 MU2 · Shared contracts and provider policy boundaries

- **Status:** 🔎 Under Review — implemented and verified locally; awaiting review/merge
- **Scope:** Additive shared contracts for listening items/responses, evidence, ListenBrainz connection/status,
  recommendations and party revision. Provider policy separating display-only (Spotify), AI-eligible
  (ListenBrainz, consent-gated) and playable audio (sample catalogue). Spotify recent and ListenBrainz recent
  adapters with timeouts, validation, deduplication, item caps and graceful failure/empty states.
- **Steps:**
  - Extend `shared/src/index.ts` with schemas and types — ✅ Complete.
  - Add provider policy constants and Spotify/ListenBrainz adapters in `api/src/providers` — ✅ Complete.
  - Add shared contract and provider unit tests for valid, empty, malformed and failing responses — ✅ Complete
    (committed red-first before implementation).
- **Acceptance criteria:** schemas parse valid payloads and reject invalid input; Spotify is never AI-eligible;
  ListenBrainz is AI-eligible only under consent; sample catalogue remains the playable source; provider failures
  map to graceful API errors without leaking internals; adapters enforce timeout and item bounds.
- **Required validation:** shared/provider unit tests, `npm run typecheck`, and an API integration check for
  empty/failed provider states.
- **Dependencies:** MU1.

### 🔎 🔐 MU3 · Spotify registration, sessions and account isolation

- **Status:** 🔎 Under Review — implemented and verified locally; awaiting review/merge
- **Scope:** Spotify PKCE OAuth registration for every host and guest; Encore account creation linked to verified
  Spotify identity; session cookie TTL, access-token refresh, logout; denied/invalid/failed/not-allowed redirects;
  auth guards on every app route; account isolation.
- **Steps:**
  - Review existing `createAuth` implementation for security and expiry handling — ✅ Complete (PKCE, state cookie,
    expiry, injectable authorize URL for tests).
  - Add auth unit tests: start redirect/PKCE, state mismatch/expiry, denied consent, failed exchange, not-allowed
    profile, successful callback and session, token refresh, logout — ✅ Complete.
  - Add API integration tests: unauthenticated routes return 401; two accounts cannot access each other's rooms,
    host actions or listening connections; positive, negative and scope-leak authorisation cases — ✅ Complete.
- **Acceptance criteria:** every host and guest must sign in through Spotify before any app use; denied and failed
  sign-in states show clear messages and create no session; logout invalidates the session; sessions never expose
  provider tokens to the browser; tests cover allowed/forbidden/cross-account access and token refresh.
- **Required validation:** auth and API authorisation tests; browser check of welcome, sign-in redirect and error
  states; `npm run typecheck`.
- **Dependencies:** MU1, MU2.

### 🔎 🎛️ MU4 · Authoritative room API, invitations and stub features

- **Status:** 🔎 Under Review — implemented and verified locally; awaiting review/merge
- **Scope:** Room service with guest capability and owner-bound host key, queue revisions, TTL and room cap;
  create/read/current/requests/close endpoints; request validation and duplicate/current suppression; Concerts and
  Merch UI/API `coming_soon` stubs preserved.
- **Steps:**
  - Review room service and add `revision` tracking on create/current/request changes — ✅ Complete.
  - Add API integration tests for create, guest read/request, duplicate/current request handling, host current/close,
    forbidden host actions, TTL expiry, room limit and stub responses — ✅ Complete.
  - Keep UI Concerts/Merch screens and stubs verified — ✅ Complete (API tests and browser stub check).
- **Acceptance criteria:** guest capability reads/requests but cannot host actions; host actions require owner account
  plus host key; invalid inputs return 400/415/404 appropriately; expiry and cap enforced; revisions increment only
  on actual state changes; stub responses match the shared preview contract.
- **Required validation:** API integration tests; browser host/guest flow check; `npm run typecheck`.
- **Dependencies:** MU2.

### 🔎 🤖 MU5 · Grounded DJ recommendation pipeline

- **Status:** 🔎 Under Review — implemented and verified locally; awaiting review/merge and live connected-account run
- **Scope:** Deterministic preset ordering and fair-rotation baseline; server-side OpenRouter client using bounded
  candidates and only consented, permitted ListenBrainz evidence; strict response validation (candidate membership,
  non-empty unique evidence IDs from the allowed evidence set, factual reason, response schema); timeout, non-2xx,
  malformed JSON, missing configuration and stale queue fallback; tests comparing model and baseline ordering;
  no Spotify content in model input.
- **Steps:**
  - Implement/maintain `fairRotation`, `fallbackRecommendation` and `recommendNext` — ✅ Complete.
  - Add DJ unit tests for all model success and failure paths, prompt privacy boundary, evidence/candidate checks
    and fallback determinism — ✅ Complete (committed red-first before implementation).
  - Add API integration tests for recommendation auth, consent gating, provider failure, model success and stale
    queue revision fallback — ✅ Complete.
  - Record a baseline comparison scenario and the known model-failure improvement — ✅ Complete (see evidence record).
- **Acceptance criteria:** model path only runs when OpenRouter is configured and at least one permitted evidence item
  is shared; every invalid/timeout/error/stale path returns deterministic fair-rotation fallback with a factual reason;
  Spotify data never appears in model input; model output cannot grant permissions; tests prove each case; baseline
  comparison documented.
- **Required validation:** DJ unit tests, API integration tests, live OpenRouter connectivity/connected-data run when
  credentials and a verified ListenBrainz account are supplied, and `npm run typecheck`.
- **Dependencies:** MU2, MU4.

### 🔎 🖥️ MU6 · Browser experience for listening and DJ insights

- **Status:** 🔎 Under Review — implemented and verified locally with mocked providers; awaiting review/merge
- **Scope:** Signed-in UI for Spotify display-only recent plays; ListenBrainz connect/consent toggle/disconnect and
  recent listens with empty/failed states; host action to request a DJ recommendation with clear model vs
  fair-rotation labelling, reason and evidence display; guest request flow; Concerts/Merch stubs; responsive and
  accessible states.
- **Steps:**
  - Add listening connection and recent-data UI with privacy copy and provider boundary labels — ✅ Complete
    (MetaBrainz OAuth connect, consent toggle, disconnect, Spotify display-only list; UI helper and synth player unit
    tests added red-first).
  - Add host recommendation panel with source label (`model` vs `fallback`), reason and evidence count/IDs — ✅ Complete.
  - Verify host/guest journeys in separate browser contexts and mobile viewport — ✅ Complete (Playwright with mocked
    providers; live Spotify sign-in verified by Jason in the browser on 18 Dec 2026).
- **Acceptance criteria:** UI never holds provider/model secrets; Spotify data is clearly labelled display-only;
  ListenBrainz consent and disconnect work; recommendation display distinguishes connected model output from
  sample/fallback rotation; host and guest flows work in separate browser contexts; empty and error states are clear;
  existing welcome, invite and stub flows remain intact.
- **Required validation:** Playwright/browser checks for sign-in states, host/guest flows, listening states and
  recommendation display; manual responsive check; `npm run build`.
- **Dependencies:** MU2, MU3, MU4, MU5.

### ⏳ 📋 MU7 · Verification, documentation and Phase 1 evidence record

- **Status:** ⏳ In Progress — local verification and README/evidence updated; live connected-account run, review, PR and
  merge remain outstanding
- **Scope:** Complete local verification (`npm ci`, `npm run typecheck`, `npm test`, `npm run build`, format check,
  Docker image/container smoke test), updated README with verified setup/architecture/limitations, evidence record
  required by the parent plan, phase status and completion record. No push or deploy without authorisation.
- **Steps:**
  - Run full validation and record exact results, failures and limitations — ✅ Complete locally (see evidence record);
    live connected-account run ⛔ Blocked.
  - Update README with verified local Docker/Postgres setup, environment variables, commands, architecture boundaries,
    sample vs connected-data distinction and known limitations — ✅ Complete.
  - Update parent plan `encore.md` completion record and evidence table, and log any scope changes as deviations — ⏳ In
    Progress (phase completion record waits for review, PR merge and live connected run; no deviation recorded).
- **Acceptance criteria:** every evidence item required by the parent plan is recorded as verified or pending with a
  reason; commands actually run and reported; README matches verified state; no secrets leaked; parent plan status
  reflects reality; clear next decision for real connected model run if credentials/account remain outstanding.
- **Required validation:** full command set above plus Docker rebuild and host/guest browser journey; report working
  path, changed files, checks, failures and next decision.
- **Dependencies:** MU1–MU6.

## 📊 Verification matrix (parent plan evidence)

| Evidence required (parent plan)             | Merge unit    | Current state                                                                                                                                                                                                                        |
| ------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Clean install, typecheck and build          | MU1, MU7      | ✅ Verified 18 Dec 2026 (`npm ci`, `npm run check`)                                                                                                                                                                                  |
| Docker image build and container smoke test | MU1, MU7      | ✅ Verified 18 Dec 2026 (image build, healthy Compose services, health/root/401/302 checks)                                                                                                                                          |
| Local Postgres container persistence        | MU1           | ✅ Verified locally on 18 Dec 2026 (restart retained data)                                                                                                                                                                           |
| Registered host and guest walkthrough       | MU3, MU4, MU6 | ✅ Verified with Playwright two-context/mobile flow using mocked providers; ✅ live Spotify sign-in verified by Jason in the browser on 18 Dec 2026                                                                                  |
| Denied sign-in                              | MU3           | ✅ Verified by auth/API tests and browser mock                                                                                                                                                                                       |
| Two-account isolation                       | MU3, MU4      | ✅ Verified by API authorisation/scope-leak tests                                                                                                                                                                                    |
| Empty and failed provider states            | MU2, MU6      | ✅ Verified by API tests for Spotify/ListenBrainz empty and failure; browser happy path verified                                                                                                                                     |
| Real connected model run                    | MU5, MU7      | ⏳ Live Spotify sign-in verified by Jason; MetaBrainz OAuth consent → ListenBrainz evidence → grounded model recommendation in the browser remains outstanding; OpenRouter connectivity verified separately with a synthetic fixture |
| Malformed and timed-out model output        | MU5           | ✅ Verified by DJ unit and API integration tests                                                                                                                                                                                     |
| Baseline comparison                         | MU5           | ✅ Recorded in evidence record below (programme vs fair rotation vs model selection)                                                                                                                                                 |
| Concerts and Merch stubs preserved          | MU4, MU6      | ✅ Verified by API tests and browser stub check                                                                                                                                                                                      |
| Known limitations documented                | MU7           | ✅ Documented in README                                                                                                                                                                                                              |

## 🧪 Evidence record (18 December 2026)

- **Clean install:** `npm ci` completed with `zod` pinned to 4.6.7; `npm audit` reports no vulnerabilities and the
  Docker image contains the same version.
- **Local checks:** `npm run check` passed: Prettier format check, `tsc --noEmit`, 42 Node tests (including UI helper
  and synth player unit tests), Next.js production build.
- **TDD remediation:** the initial uncommitted implementation-first work breached `TEST_DRIVEN_DEVELOPMENT.md`. It
  was reworked before committing into red-first `[tdd-red]` → green commit pairs for contracts/providers, DJ/OpenRouter,
  auth, HTTP adapter, API and UI. Each red commit was checked in an isolated worktree and failed before its green
  commit passed; the browser journey test was included with the UI red commit and passed after the UI green commit. The
  historical process breach is recorded here rather than hidden; the configuration/docs foundation commit is a
  documented TDD exception for infrastructure/documentation with no testable unit boundary.
- **Browser checks:** `npm run test:e2e` passed with mocked Spotify, MetaBrainz and OpenRouter providers:
  host sign-in and listening room, Spotify display-only list, MetaBrainz OAuth connection, AI-sharing toggle,
  ListenBrainz recent evidence, grounded model recommendation display, queueing the suggested track, host playback
  toggle, invite link, guest sign-in in mobile viewport with request flow and forbidden host controls absent,
  Concerts/Merch `coming_soon` screens, and cancelled Spotify sign-in.
- **Docker:** `docker compose build` succeeded; `docker compose up -d --wait` left `encore` and `postgres` healthy;
  environment variables for Spotify, MetaBrainz and OpenRouter were present in the container; `/api/health` returned
  200, `/api/programmes` and `/api/auth/musicbrainz/start` returned 401 unauthenticated, and Spotify start returned 302.
- **Postgres:** named-volume persistence across container restart was verified in the earlier smoke check.
- **Live OpenRouter connectivity:** a call through `recommendNext` using a synthetic evidence fixture returned
  `source: "model"` with a valid candidate track and evidence ID. This verifies key/model connectivity and response
  validation only; it is **not** a real connected-account run.
- **Baseline comparison:** `programme` orders by distance from each preset's target BPM; `fairRotation` prioritises
  unique requested tracks first and then preset order; the model receives bounded candidates plus consented evidence
  and must return a candidate ID with valid unique evidence IDs. Tests in `api/src/dj/dj.test.ts` and
  `api/src/api.test.ts` cover these orderings; the recorded model-failure improvement is deterministic fair-rotation
  fallback on malformed, unknown, duplicate, errored, timed-out and stale-revision output.
- **Live Spotify sign-in:** Jason successfully signed in through Spotify in the browser against the local app on
  18 December 2026 (reported in session).
- **Outstanding:** the end-to-end connected model run still requires MetaBrainz OAuth consent → ListenBrainz recent
  evidence → a grounded model recommendation in the browser, using the now-verified Spotify sign-in. No push or
  deployment was made; rule conflicts above remain open.

## ⚠️ Risks and unresolved decisions

- **Real connected model run:** needs an active, permitted ListenBrainz account/username (or approved alternative)
  and the local OpenRouter configuration verified against the live service. Until supplied, connected-data evidence
  remains pending and must not be presented as live.
- **Spotify access limits:** approved-user and Premium/tier limits may constrain reviewer access; verify current terms
  and report honestly before submission.
- **Persistence:** accounts, sessions, rooms and listening connections remain in memory in Phase 1; PostgreSQL is
  provisioned as infrastructure only until Phase 2 ORM/migrations/persistence work.
- **Unused `SPOTIFY_CLIENT_SECRET` in local `.env`:** the current PKCE flow does not use a client secret; decide whether
  to keep the public-client flow (remove from local `.env`) or wire a confidential-client exchange.
- **Dependency advisory:** resolved; `zod` upgraded from 4.3.5 to 4.6.7, with clean install, typecheck, 42 tests,
  browser checks and Docker rebuild verified.
- **Prettier/format state:** existing recovered files are compact and may not pass `format:check`; format touched
  source in MU1 before claiming checks clean.
- **Phase 4 persistent volume:** ECS persistent-volume mechanism (for example EFS), backups, retention and recovery
  remain to be verified with Terraform in Phase 4.
- **Rule conflicts:** branch/PR granularity and CI gate timing above require explicit human decisions.

## 📝 Deviations

None recorded.
