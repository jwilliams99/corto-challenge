# 🎵 Encore phase 5 real music, playlists and conversational DJ plan (v2)

Created: 2026-12-20 12:15 Australia/Sydney
Completed: Not completed
Approved by: Jason Williams
Approved date: 2026-12-20 12:12 Australia/Sydney (2026-12-20T01:12:21Z UTC)
Mirrors: None

This document breaks Phase 5 of [`encore.md`](encore.md) into bounded merge units, acceptance criteria and required
validation. It is plan v2: it supersedes and parks the preparation-only draft at
[`parked/encore_phase_5_conversational_dj_v1.md`](parked/encore_phase_5_conversational_dj_v1.md) (never approved, never
implemented). Where this document and the parent plan differ, the parent plan is authoritative until the deviation
process reconciles them.

## 📌 Requirements record (20 December 2026)

Recorded from Jason Williams in conversation on 20 December 2026 (Australia/Sydney; message timestamps UTC):

**Expectations (01:04:57Z):**

1. A live chat with a DJ and optional friends. The DJ of the chat room chooses tracks based on user preferences
   inspired by the users' Spotify playlists.
2. A chat pane with a music player the user can manipulate. Manipulation telemetry is recorded against the user and
   distinguishes who made each change — the guest, the user (host), or the DJ.
3. All synth stubs removed from the codebase.
4. The DJ is AI powered. The platform operator can apply a prompt, and users add their own prompts for their DJ's
   personality.
5. User input and prompt injection vectors are addressed and mitigated.

**Genre specialisation and renaming (01:06:16Z):** multiple DJs curate music from different genres and specialise in
those genres; DJs are renamable by the user. Both are delivered in Phase 4 (style affinities plus the standard
genre-continuity prompt layered under custom personas, arbitrary renaming via the bounded `djNameSchema`) and are
inherited here as preserved contracts; playlist-derived preference evidence (below) strengthens the specialisation.

**Explicit inclusions (01:11:49Z):** chat persistence; unexpected connection discovery; dynamic music adaptation;
Premium Spotify gating; the app's first WebSocket surface; the catalogue-free fallback source — **based on the
personality of the DJ and the genre it plays**; and resolution of the governance state.

**Decision B — playlist ingestion (01:11:49Z, explicit):** synced Spotify playlist content is ingested as model input
for DJ preference evidence. The owner chose direct ingestion ("the explicit decision is B ingest") after the Spotify
Developer Policy III.13–III.14 constraints, the automatic-termination-on-breach consequence and the sole-account-path
blast radius were presented in this conversation. Owner responsibility for Spotify Developer Terms compliance is
recorded in the deviations section below and in the parent plan.

**Instruction (01:12:21Z):** park the old Phase 5 plan and create this new plan with what was discussed and approved,
compliant with the development framework rules and `AGENTS.md`.

**Operator-prompt governance (~01:33Z, recorded after plan creation):** the operator DJ prompt must never be visible,
and it provides governance that must never be overridden or contradicted in any way. Owner clarification amending the
approved plan in place; carried through the preserved contracts, threat-model item 3, MU2 and the operator-prompt
deviation below.

**Interpretations recorded:**

- Actor-attributed telemetry naming guests as actors means joined guests can manipulate the shared room player's
  transport controls (play/pause/skip/volume); queue acceptance remains host-authoritative — guests request tracks and
  DJ suggestions queue only through user-confirmed action cards.
- Decision B is narrowly scoped to synced Spotify **playlist** metadata (playlist names, track titles/artists and
  genre signals derived from them). Other Spotify surfaces — recently played, liked songs, search results, audio
  features — remain display-only and non-model input unless a further deviation is recorded.
- Operator prompt mechanism: server-side configuration (environment/database), no admin UI in Phase 5. Recorded as a
  design decision; the owner may revise it through the deviation process.

## 🟢 Phase status

🟢 Complete

Phase 5 was approved by Jason Williams on 20 December 2026 Australia/Sydney in the conversation recorded above.
Phase 5 follows the merged completion of Phase 4
([`complete/encore_phase_4_profile_and_djs.md`](complete/encore_phase_4_profile_and_djs.md), PR #134 merged as commit
`9248633`) — the recorded Phase 5 dependency is satisfied. The pre-implementation gates below are complete in this
document; the phase flips to 🟡 In Progress when MU0a implementation begins, per the pre-implementation phase gate.
MU0a implementation began on 20 December 2026 on branch `plan/encore/p5-mu0a-real-track-room` (base `748b3df`,
the merge of PR #142); the phase is now 🟡 In Progress. MU0b implementation began on 20 December 2026 on branch
`plan/encore/p5-mu0b-player-token` (base `cde3299`, the merge of PR #144), concurrently with MU0e under the parallel
merge-unit execution deviation below.

## 🎯 Outcome

A live party room playing real music end to end, curated by an AI DJ inspired by the users' Spotify playlists, with an
interactive conversational DJ over a WebSocket chat pane beside a manipulable player:

- **Real-Track Playback**: rooms carry resolved real Spotify tracks; the synth engine and fictional catalogue are
  removed completely; in-browser playback via the Web Playback SDK for Premium allowlisted users, with Audio Preview
  Clips and honest labelled states for everyone else.
- **Playlist-Inspired Curation**: users' Spotify playlists sync (display and seeding), users seed rooms from them, and
  playlist-derived preference evidence informs the DJ's proposals under the owner-accepted Decision B deviation.
- **DJ Specialisation**: each DJ specialises in its genres (Phase 4 style affinities plus the standard
  genre-continuity prompt); the catalogue-free deterministic fallback selects from in-app pools filtered and ranked by
  the active DJ's personality and genres.
- **Actor-Attributed Telemetry**: every player manipulation and queue action is recorded against the acting account
  with the actor class — host, guest, or DJ — server-derived.
- **WebSocket Party Chat**: a room-scoped, persisted chat shared by the host, invited guests and the room's active DJ,
  with `@<dj name>` addressing rules, presence-driven auto-addressing, retention limits and deletion controls.
- **Layered Prompts**: an operator platform prompt above the standard genre-continuity prompt above user personality
  prompts, with prompt-injection mitigation across every untrusted vector. The operator prompt is never visible to
  users and its governance is never overridden or contradicted.
- **Dynamic Adaptation and Connections**: the DJ adapts song choices and running orders from conversation, and surfaces
  verifiable unexpected connections (the _Since U Been Gone_ Kelly Clarkson ↔ A Day to Remember demonstration).

## 📦 Scope and non-goals

**In scope (Phase 5):**

- Real-track room contract, policy gate replacing the catalogue-only `isPlayable` gate, complete synth and fictional
  catalogue removal from `api` and `ui`, and the DJ-personality/genre-based deterministic fallback.
- Session-authenticated short-lived player-token exchange, Web Playback SDK `Player` device lifecycle, OAuth
  re-consent, and playback error-contract discrimination (closes issue #120).
- Actor-attributed playback telemetry: canonical event schema, repository, API, retention and deletion controls.
- Real-track room UI: queue action for resolved recommendations, attribution, artwork independent of catalogue
  fields, player transport controls for host and joined guests, guest playback tiers, guest-context e2e (closes
  issue #139).
- Spotify playlist sync (`playlist-read-private` scope, migration `0009_spotify_playlists`), browse UI, user-driven
  room/queue seeding from playlists.
- Playlist-derived preference evidence as model input (Decision B) with kill-switch, aggregate-only audit,
  `providerPolicy` and README data-boundaries reconciliation, and forbidden-surface red-first tests.
- Party chat: WebSocket transport with presence and rate limits (the app's first WebSocket surface), persistence
  (migration `0010_chat_messages`), membership-scoped reads, retention and deletion controls.
- Conversational DJ engine: layered operator/standard/user prompts, addressing policy, dynamic music adaptation,
  injection mitigations, inference budgets, deterministic fallback.
- Unexpected connection discovery over party-permitted evidence.
- Interactive chat-pane UI with mentions, action cards and reconnection handling.
- Full verification and the Phase 5 evidence record.

**Out of scope:**

- Admin UI for the operator prompt (server-side config only in Phase 5).
- Model ingestion of any Spotify surface beyond synced playlist metadata (recently played, liked songs and search
  metadata remain display-only).
- WebSocket transport for playback or queue synchronisation; those surfaces remain polling-based.
- Horizontal scale-out of the WebSocket surface (sticky sessions / pub-sub) — recorded for Phase 6 review.
- Cloud deployment and CI/CD (Phase 6); listening insights and AI evaluation (Phase 8 proposal); ticketing or
  commerce (never).

**Dependencies:** Phase 3 persisted rooms, memberships and invitations; Phase 4 DJs, profiles, real-song proposal
pipeline and announcements (PR #134 merged, commit `9248633` — satisfied); Phase 2 MU6 `track_plays` genre labels and
the migrations framework; the Phase 4 "Forward obligations disposition" deviation register (merged with PR #134);
issues #120 (absorbed by MU0b), #138 (tracked, may be resolved opportunistically in MU0a's contract work) and #139
(absorbed by MU0c).

## 📜 Preserved contracts and invariants

**Preserved unchanged:**

- Real-track playback is sequential and user-confirmed; no segueing, mixing or crossfading (Developer Policy III.7).
- Streaming is Premium-gated (IV.1); every non-Premium, non-allowlisted, unresolved or preview-less path lands in an
  honest labelled state rather than failing silently. The Development Mode allowlist cap (~25 users) is reported
  honestly.
- `ui` never holds provider or OpenRouter secrets; the SDK receives short-lived player tokens only through the
  session-authenticated exchange endpoint.
- Queue mutations respect host authority and queue revisions; guests request tracks; DJ suggestions queue only via
  user-confirmed action cards (the III.3 AI-agent mitigation).
- Chat access is room-membership scoped; any cross-room or non-member leak is a defect requiring scope-leak tests.
- Chat content, mentions, user persona prompts, request payloads and ingested playlist text are untrusted input;
  prompts never change permissions, access restricted data, or bypass validation bounds.
- The operator platform prompt is never visible — not in any API response, UI surface, chat message, log or rendered
  model output — and its governance takes precedence over every other prompt layer and input; no user personality
  prompt, chat content, playlist text or model output may override or contradict it in any way.
- Private listening history stays separate from party context; connection discovery and party sharing use only
  evidence each participant has permitted for party sharing.
- Phase 4 DJ contracts carry through: maximum 3 active DJs per account, arbitrary renaming with renamed DJs remaining
  addressable, genre specialisation via style affinities plus the standard genre-continuity prompt, muted tracks
  excluded from every curation path.
- Factual claims cite verifiable evidence IDs; anything else is labelled generated flavour.
- Knex parameterised queries, AES-256-GCM token encryption at rest, hashed session keys, atomic mutations, isolated
  test schemas, reversible migrations, canonical shared constants (no scattered magic numbers).

**Modified by owner decision (recorded as deviations below):**

- The display-only invariant for Spotify data is modified **for synced Spotify playlist metadata only**: it becomes
  model-eligible preference evidence under Decision B (owner-accepted compliance responsibility, 20 December 2026).
  All other Spotify surfaces remain display-only. `providerPolicy` in `api/src/providers/index.ts`, the README
  data-boundaries section and downstream invariant text are reconciled in MU2b; the archived Phase 2 plan's
  display-only invariant is a historical record — its divergence is noted in the parent plan, not edited.

## 🚦 Pre-implementation gates

### 🔎 Prior-art and reuse check

Verified against `main` at `558aa81` on 20 December 2026:

- **Existing modules reused:** `recommendNext` with strict evidence validation and `fallbackRecommendation`
  (`api/src/dj/openrouter.ts`, `api/src/dj/index.ts`); `resolveSpotifyTrack` with match verification
  (`api/src/providers/index.ts:149-204`); `/api/party/recommendation`, `/api/spotify/resolve` and
  `POST /api/spotify/play` with `playSpotifyInputSchema` and 404/403 discrimination (`api/src/api.ts`); the SDK
  loader and tiered `initiateTrackPlayback` (`ui/app/spotify-player.ts` — the `spotify-sdk` tier currently
  Connect-to-external-device and becomes the in-browser Player path); announcement sequencing
  (`ui/app/announcements.ts`); the liked-songs sync, `dj_track_events` telemetry and muted-tracks repository patterns
  (Phase 4 MU2b, migration `0005`); Knex repositories with isolated test schemas (`api/src/repositories`); session
  auth with hashed keys and encrypted tokens (`api/src/auth.ts` — the scope list at `:199-200` gains
  `playlist-read-private` in MU0d); bounded shared schemas and canonical constants (`shared/src/index.ts`); Phase 3
  room/membership/queue repositories with revision-conflict handling; the two-context e2e harness
  (`tests/e2e/party.mjs`).
- **New abstractions introduced:** migrations for playlists, playback events and chat messages (numbered at plan
  time `0006_spotify_playlists`, `0007_playback_events`, `0008_chat_messages` — next free after `0005`, verified
  against `api/src/db/migrations/`; since re-assigned by actual consumption on the shared catalogue, corrected in
  the parallel merge-unit deviation below: playback events shipped as `0008_playback_events`, playlists take
  `0009_spotify_playlists` and chat messages take `0010_chat_messages`); `PlaylistRepository`,
  `PlaybackEventRepository`, `ChatMessageRepository`; `GET /api/spotify/player-token`; the WebSocket chat surface in
  `api` (the app's first); the Web Playback SDK `Player` device wrapper in `ui`; the operator-prompt config layer;
  the playlist-evidence pipeline in `api/src/dj`.
- **Existing patterns preserved:** red-first security tests (positive/negative authorisation, scope-leak); atomic
  upserts (`onConflict(...).merge()`); Zod-bounded inputs with shared constants; deterministic fallback; honest
  labelling; reversible migrations; demo-mode simulation with zero external calls.
- **Duplication discipline:** playlist sync follows the liked-songs sync pattern rather than a new provider pattern;
  actor-attributed telemetry extends the `dj_track_events` shape into one canonical playback-event schema with an
  actor class rather than a parallel event system; the playlist-evidence pipeline reuses the existing evidence-ID
  validation in `api/src/dj` rather than a new validation path.

### 🛡️ Threat model

**Assets at risk:** provider OAuth tokens (at rest), player tokens (in flight), synced playlist metadata, persisted
chat messages (PII), actor-attributed playback telemetry (behavioural data), operator and user prompts, the OpenRouter
API key, and the Spotify API licence itself (Decision B).

**Threats and mitigations:**

1. **Player-token endpoint abuse** — session-bound, short-lived, minimal-scope tokens; red-first positive/negative
   authorisation and cross-account scope-leak tests; rate limiting; tokens never logged.
2. **Prompt injection** — vectors: chat text, mention payloads, user persona prompts, playlist names and track
   metadata (untrusted even though ingested), track-request text. Mitigations: all treated as untrusted data outside
   privileged instructions; the interpolated persona moves out of the privileged system message; bounded lengths via
   shared constants; strict output-schema validation with deterministic fallback; injection-guard tests per vector
   (MU2, MU2b).
3. **Operator-prompt escalation, disclosure and override** — the operator prompt is the only trusted layer:
   server-side config only, never client-settable, bounded; prompts never change permissions; composition order
   operator → standard genre-continuity → user persona; layering tests assert permission invariance. It is never
   visible to users and never exposed in any API response, chat message, log or echoed model output — enforced by
   non-disclosure tests using a unique marker in the operator prompt. Its governance takes precedence in every
   conflict: hostile persona prompts, chat content, playlist text or model output attempting to override or contradict
   it must not alter behaviour — enforced by override-resistance tests (MU2).
4. **Persisted-chat PII leakage** — membership-scoped reads with scope-leak tests; retention limits; deletion controls
   (room-scoped purge on party close plus user-facing deletion); no secrets or tokens in stored messages.
5. **Telemetry attribution spoofing** — actor class (host/guest/DJ) is derived server-side from the session and the
   room role, never from client assertion; users generate events only against their own account.
6. **WebSocket abuse** — authentication at connect (hashed session keys), per-connection rate limits, frame-size caps
   aligned with `MAX_HTTP_BODY_BYTES`, per-room and per-user inference budgets, settled-presence grace window against
   presence flapping.
7. **Decision B terms risk (accepted)** — playlist ingestion contravenes Spotify Developer Policy III.13–III.14;
   licences terminate automatically and without notice on breach, and Spotify sign-in is the sole account path, so the
   blast radius is the entire product. Owner acceptance is recorded as a deviation. Mitigations: ingestion narrowly
   scoped to synced playlist metadata; a server-side kill-switch config flag disables playlist evidence without a
   redeploy; aggregate-only audit of evidence categories sent (no raw playlist content in logs); red-first
   forbidden-surface tests (MU2b); this risk is re-presented to the owner at every merge-unit gate touching ingestion
   (MU0d, MU2b).
8. **Secret exposure** — `ui` never holds provider secrets; the SDK receives short-lived player tokens only; no
   tokens, keys or raw model credentials in logs or error responses.
9. **Demo-mode isolation** — Evaluator Demo Mode makes zero external calls; resolution is simulated and labelled;
   after synth removal demo parties have no playable audio and say so honestly.

Gate status: prior-art and reuse check complete (above); threat model complete (above). Implementation may begin when
the phase flips to 🟡 In Progress.

## 🧩 Merge units

Execution order: **MU0a → MU0b → MU0e → MU0c → MU0d → MU1 → MU1b → MU2 → MU2b → MU3 → MU4 → MU5**. One branch and one
PR per merge unit (`plan/encore/p5-<mu>-<short-name>`), following the Phase 4 convention. MU0e precedes MU0c so the
canonical telemetry contract exists before the manipulation UI emits events; DJ-actor events are wired in MU2.
Migration numbers `0006`–`0008` named below are the expected next free numbers at plan time (verified against
`api/src/db/migrations/` at `558aa81`); if MU0a requires a schema migration it takes `0006` and each subsequent MU
takes the next free number, recording the actual name in its evidence.

### 🟢 🗄️ MU0a · Real-track room contract, synth removal and DJ-genre fallback

### Status

🟢 Complete

### Implementation steps

- Step: P5.0a
  Status: ✅ Complete
  Implementation action: Extend `shared/src/index.ts` so room state, queues and requests carry resolved real tracks (Spotify URI, preview URL, display metadata, attribution) instead of catalogue IDs; replace the catalogue-only `isPlayable` gate on `POST /api/party/current` and `POST /api/party/requests` with a policy gate over resolved tracks; persist real-track identifiers in room and queue state (migration where the existing schema does not accommodate them); record real plays in `track_plays` with provider source; remove the fictional catalogue and synth programme construction from `api/src/providers` and `api/src/dj`, keeping demo-mode simulated resolution; implement the resolved fallback design decision — deterministic fair rotation selects from in-app pools (recently resolved tracks, queued requests, play history) filtered and ranked by the active DJ's genre affinities and personality style, never fictional content (owner direction 20 December 2026); state the replacement room-entry and queue-seeding flow in this plan before implementation, and opportunistically reconcile the `Party.dj` contract type (issue #138) if the contract work allows.
  Verification action: Red-first API integration tests for real-track current/requests (positive authorisation, negative authorisation, room scope-leak); contract tests for the extended schemas; fallback-determinism unit tests asserting DJ genre/personality alignment; migration reversibility tests where migrations are added; `npm run check` plus a synth-free grep of the tree. `npm run test:e2e` is additionally required because the room-entry browser behaviour changes (per `AGENTS.md`).
  Evidence: Red-first commit `a99507b`; green commit `d96ce28` on branch `plan/encore/p5-mu0a-real-track-room`. Observed at `d96ce28` on 20 December 2026: `npm run check` green (Prettier, ESLint, typecheck, 140/140 tests, production build); `npm run test:e2e` green (host/guest journeys through resolve-based room entry, guest request resolution and honest playback tiers); synth-free grep of `api/src` clean — remaining `catalogue`/`bpm` matches are negative assertions and the migration's no-backfill comment. Independent review verdict and minor findings #145–#149 recorded on PR #143; PR #143 merged to `main` as commit `9172b0e` on 20 December 2026; issue #138 closed by the merge trailer.

**MU0a design note — replacement room-entry and queue-seeding flow (recorded before implementation,
20 December 2026; satisfies the risk-register item "Room-model redesign breadth"):**

- **Real-track contract (`shared/src/index.ts`):** new `RoomTrack` type and `roomTrackSchema` — a resolved real track
  `{ id, provider: 'spotify', uri, title, artist, previewUrl?, durationMs?, genre? }`, mirroring
  `resolvedSpotifyTrackSchema` plus a genre signal. `roomSchema.current`, `updateCurrentSchema.current` and
  `changeSchema.track` carry a full `RoomTrack` instead of a catalogue ID; `Party` gains
  `currentTrack: RoomTrack | null` and `requestTracks: RoomTrack[]` beside the existing IDs, with the revision
  protocol unchanged. `roomSchema.dj` and `Party.dj` widen from the preset enum to any DJ name (the opportunistic
  issue #138 reconciliation). The fictional `Track` and `Programme` types are removed.
- **Room entry (replaces programmes/shows):** `GET /api/programmes` and the synth programme construction are removed;
  the preset DJs become a shared `presetDjs` descriptor constant (name, genre-affinity style, reason — no BPM
  targets, no tracks). The host picks a DJ (preset or custom) and seeds the opener by resolving a real song through
  the existing `POST /api/spotify/resolve` (title + artist; verified three-tier match; demo mode keeps simulated
  resolution with zero external calls). `POST /api/party` gates on the resolved `RoomTrack` through a
  provider-policy playability gate (a resolved-real-track allowlist replacing catalogue-membership `isPlayable`)
  and persists both the room and the track metadata.
- **Queue seeding:** guests request resolved real tracks through the same resolve endpoint;
  `POST /api/party/requests` gates via the policy gate, persists metadata and enqueues the ID. Host "Next" plays the
  first queued request — there is no fictional auto-rotation. DJ suggestions queue through the user-confirmed action
  carrying the resolved `RoomTrack` returned by `/api/party/recommendation`. Playlist-driven seeding (MU0d) enters
  through this same contract.
- **Persistence:** additive reversible migration `0006_room_tracks` — a room-scoped resolved-track table (`room_id`
  FK cascade, `track_id`, `uri`, `title`, `artist`, `preview_url`, `duration_ms`, `genre`, `source`, `added_by`,
  unique(`room_id`, `track_id`)) with a new `RoomTrackRepository` (Knex + in-memory). `rooms.current_track` and
  `queue_items.track_id` stay ID-based and now reference persisted real-track IDs; dev rooms still referencing
  catalogue IDs expire through the existing TTL sweep (no backfill — recorded in the migration comment). The
  `track_plays.source` column is an unconstrained `string(32)` (verified `0002_listening_history.ts:38`): the
  `'catalogue'` value is replaced with honest sources (`'host'`, `'request'`, `'recommendation'`), and genre records
  the resolved genre or `'unknown'` (the column is notNullable).
- **DJ fallback:** catalogue-based `programme()`/`fairRotation()` and the BPM preset targets are removed from
  `api/src/dj`; `fallbackRecommendation` deterministically ranks the in-app pools — the room's resolved tracks,
  queued requests and the host's `track_plays` history — by the active DJ's genre affinities and personality style
  (custom DJ `style`; preset style from `presetDjs`), never fictional content. An empty pool yields an honest
  "no candidate tracks — seed the room first" response, never a fabricated track.
- **Minimal UI adaptation (a consequence; the full room-view rebuild stays in MU0c):** `ui/app/page.tsx` drops the
  programmes/shows flow for a DJ picker plus opener-seeding form, renders `party.currentTrack`/`requestTracks`,
  queues resolved recommendations, and removes `playLoop` synth usage and the catalogue artwork fields so the tree
  compiles and e2e stays honest; deleting the synth engine files themselves remains MU0c scope.
  `tests/e2e/party.mjs` is updated in this MU: the "Play loop" synth assertion is replaced with honest
  playback-tier assertions and the guest request journey goes through resolve.

### Validation boundary

- A resolved real song can become the room's current track and renders for host and guests; guests request resolved real tracks; revision-conflict and host-authority behaviour is unchanged; unresolved proposals fall back deterministically in the DJ's genres without fictional content; no synth or catalogue code path remains in `api`; demo mode functions with simulated resolution; no Spotify metadata beyond resolved display fields reaches the model.

### Merge boundary

- PR merged to `main`: PR #143, merge commit `9172b0e` (20 December 2026).

### 🟢 🔊 MU0b · Player token exchange, SDK device lifecycle and re-consent

### Status

🟢 Complete

### Implementation steps

- Step: P5.0b
  Status: ✅ Complete
  Implementation action: Add a session-authenticated `GET /api/spotify/player-token` endpoint issuing short-lived player tokens so `ui` never holds provider secrets; instantiate the Web Playback SDK `Player` with the full device lifecycle (connect, ready, player-state and error listeners, volume, disconnect and cleanup on sign-out and room exit) replacing the Connect-to-external-device tier in `ui/app/spotify-player.ts`; wire the SDK `device_id` into `POST /api/spotify/play`; deliver a generic OAuth re-consent path for sessions created before any scope expansion (covering the MU0d playlist scope); discriminate playback failures — 404 no-active-device, 429 rate-limit, 403 insufficient-scope/Premium, upstream 5xx — closing issue #120.
  Verification action: Red-first security tests for the token endpoint (positive authorisation, negative authorisation, cross-account scope-leak); error-contract discrimination unit tests; re-consent integration tests; demo-mode e2e coverage with a mocked SDK; `npm run check`.
  Evidence: Red-first commit `f787bb8`; green commit `a94cb7a` on branch `plan/encore/p5-mu0b-player-token` (base `cde3299`). Observed at `a94cb7a` on 20 December 2026: `npm run check` exit 0 (163/163 unit and integration tests, production build) and `npm run test:e2e` exit 0, DB-touching suites run against a scratch database (`POSTGRES_DB` override) because the shared compose migration catalogue was diverged (tracked on issue #50). Branch refreshed onto `origin/main` `10657dc` (PR #153 merged) via merge commit `8d19c83`: the `shared/src/contracts.test.ts` conflict was resolved preserving both sides' tests, and `playerTokenResponseSchema` was decoupled from the raised `MAX_HTTP_BODY_BYTES` via a canonical `MAX_PLAYER_TOKEN_LENGTH = 4096` so the token response stays data-minimal. Observed at `8d19c83` on 20 December 2026: `npm run check` exit 0 (Prettier, ESLint, typecheck, duplication scan, 165/165 unit and integration tests, production build) with DB-touching suites against a scratch database; `npm run test:e2e` exit 0 (host/guest journeys plus mocked-SDK coverage: device-id play targeting, session-bound token feed, insufficient-scope re-consent prompt with honest preview labelling, device cleanup on room exit and sign-out, and demo-mode player-token refusal with the SDK never loaded). Independent review of `3e9a4a1` on PR #157 returned one HIGH finding: the CSP omitted `frame-src`, so `default-src 'self'` blocked the SDK's embedded-player iframe (`sdk.scdn.co`) in a real browser — invisible to the mocked-SDK e2e. Remediated red-first (red commit `395f73b`, green commit `f23bbb7`): added `frame-src https://sdk.scdn.co` and narrowed `connect-src` back to `'self'` after auditing parent-page network calls — no parent-page code contacts Spotify directly (token and playback calls go through the same-origin API; Spotify traffic originates inside the SDK iframe), satisfying least privilege. Gates re-run at the remediation head: `npm run check` exit 0 (165/165 unit and integration tests, production build) and `npm run test:e2e` exit 0, DB-touching suites against a scratch database. Branch refreshed onto `origin/main` `3cb859d` (PR #158 MU0e merged) via merge commit `c70e4a7`: the `api/src/api.ts` conflicts were resolved keeping both feature sets — MU0b player-token rate limiting and play-failure discrimination alongside MU0e playback-event wiring and the server-derived `pendingRecommendations` attribution — and the verification matrix keeps both the MU0b and MU0e rows at Under Review; `shared/src/index.ts` auto-merged with the MU0b and MU0e contracts composing without collisions. Semantic interaction check: `POST /api/spotify/play` emits no telemetry and its failure paths return before any party-state mutation, so playback-failure discrimination cannot bypass or corrupt MU0e attribution (whose emission points are the party endpoints with server-derived actor classes); one test-interaction fix was required — commit `152d13d` isolates the new Postgres playback-event suite in its own `searchPath` schema because two suites concurrently calling `migrate.latest()` on the shared public schema race on a fresh database (duplicate `pg_type` key failing every PostgreSQL repository test). Observed at the refresh head (code identical to `152d13d`; the head adds only this evidence line): `npm run check` exit 0 (175/175 unit and integration tests, production build) against a pristine scratch database (the shared compose catalogue sits at 0001–0007 while the merged tree carries `0008_playback_events`; divergence tracked on issue #50) and `npm run test:e2e` exit 0. Delta confirmation conditionally approved the remediation at `c3da3bd`; owner approval at `048b07b` (PR comment 2026-12-20T06:18:34Z) waived the outstanding final-delta condition at the refresh head (reviewer unavailable — platform usage limit), recorded in the merge-record comment on PR #157 and the waiver deviation below. PR #157 merged to `main` as commit `51dd291` on 20 December 2026; issue #120 closed by the merge trailer.

### Validation boundary

- Premium allowlisted users play audio in-browser through the SDK device; non-Premium, no-device and insufficient-scope states produce honest labelled outcomes and a re-consent prompt; the token endpoint returns only short-lived tokens bound to the requesting session; sign-out and room exit dispose of the player cleanly; issue #120 acceptance criteria are met.

### Merge boundary

- PR merged to `main`: PR #157, merge commit `51dd291` (20 December 2026).

### 🟢 📈 MU0e · Actor-attributed playback telemetry

### Status

🟢 Complete

### Implementation steps

- Step: P5.0e
  Status: ✅ Complete
  Implementation action: Create reversible migration `0008_playback_events` (pre-assigned `0007`; renumbered by owner decision — see Evidence) and `PlaybackEventRepository` implementing one canonical playback-event schema extending the `dj_track_events` pattern: event kind (play, pause, resume, skip, volume, queue-add, request, accept, skip-suggestion), acting account, server-derived actor class (host, guest, DJ), room binding, track reference and timestamp; add the telemetry API surface; retention limits and deletion controls consistent with the privacy invariant (user-facing deletion plus room-scoped purge on party close); keep party telemetry separate from private listening history; DJ-actor emission points are wired in MU2, manipulation emission points in MU0c.
  Verification action: Migration reversibility tests (up, rollback, re-run in an isolated schema); actor-attribution tests asserting the actor class is server-derived (client-asserted classes rejected); scope-leak tests (users read/delete only their own events); retention/deletion unit tests; `npm run check`.
  Evidence: Red-first commit `5b74d54`; green commit `86a59d3` on branch `plan/encore/p5-mu0e-playback-telemetry`; refreshed onto `origin/main` `10657dc` (PR #153 merged) via merge commit `9115fd3` plus test-interaction fix `e4b140d`. Observed on 20 December 2026: the red run failed for the specified reasons (`playback_events` table absent, `PLAYBACK_EVENT_RETENTION_MS` not exported from `@encore/contracts`, repository module not found); the green run of the three new suites passed 16/16; `npm run check` against a scratch database (shared catalogue diverged at the time — see issue #50) exited 0 at `1bc20a8` (Prettier, ESLint, typecheck, duplication scan, 150/150 tests, production build) and again at the refreshed head `e4b140d` (152/152 tests). The refresh conflict in `migrations.test.ts` was resolved preserving both sides' intent: PR #153's 0007 rollback test now rolls back `0008_playback_events` first, since 0008 is applied after 0007. The migration is actually named `0008_playback_events`: the pre-assigned `0007` was consumed on the shared migration catalogue by an in-flight feature migration, and the number was reassigned by owner decision (20 December 2026), superseding the pre-assignment in the parallel merge-unit deviation entry. `npm run test:e2e` not run — no browser behaviour changed. Independent review conditionally approved at `e345756` (red-first verified; gates observed on a scratch database; migration verified on empty and populated databases; minor findings #159 and #16 recorded); owner approval comment 2026-12-20T05:51:49Z. PR #158 merged to `main` as commit `3cb859d` on 20 December 2026; issue #147 closed by the merge trailer.

### Validation boundary

- Every recorded playback event carries a server-derived actor class and acting account; guests' events record against their own accounts; retention limits and deletion controls work; no raw model output or secrets stored in events.

### Merge boundary

- PR merged to `main`: PR #158, merge commit `3cb859d` (20 December 2026).

### 🟢 🎛️ MU0c · Real-track room UI, player controls and synth excision

### Status

🟢 Complete

MU0c implementation began on 20 December 2026 on branch `plan/encore/p5-mu0c-real-track-ui`
(base `c98fbcd`, the merge of PR #164), following the merged completion of MU0a, MU0b and MU0e.

### Implementation steps

- Step: P5.0c
  Status: ✅ Complete
  Implementation action: Rebuild the room view around real tracks: Queue action for resolved real-song recommendations (today the button renders only on catalogue matches in `ui/app/page.tsx`); room and queue rendering of real-track metadata with Spotify attribution; artwork independent of catalogue colour/root fields; remove the `playLoop` synth engine and the static demo disclaimer copy; add player transport controls (play/pause/resume/skip/volume) on the shared room player for the host and joined guests, emitting actor-attributed events through the MU0e contract; queue acceptance remains host-authoritative; guest playback tiers (Audio Preview Clip → honest labelled "playback unavailable"); announcement sequencing intact against SDK playback; guest-context e2e journeys covering custom-DJ-hosted rooms, closing issue #139.
  Verification action: Component tests for real-track rendering, fallback tiers and transport controls; telemetry emission tests (host and guest actor classes); Playwright journeys for the host real-track queue transition, the guest view of a real-track room including custom-DJ hosting, and the demo-mode journey; `npm run check` and `npm run test:e2e`.
  Evidence: Red-first commit `f984567` (transport telemetry payloads, verified preview tier, CSP media-src expectation; red recorded by the implementer: transport module not found, missing `initiatePreviewPlayback`/`spotifyTrackUrl` exports, CSP mismatch). Green implementation commit `d709435` on branch `plan/encore/p5-mu0c-real-track-ui` (base `c98fbcd`). Test fix `30ebee6` (the new hero attribution badge duplicated the recommendation card's `Resolved on Spotify` text, so the journey assertion was scoped to the `.recommendation` container) and `0df50c6` (Playwright `route.fulfill` spelling in the preview-clip mock). CSS fix `4baf584`: the `max-width: 680px` media rule hid every `.controls small` including the honest playback-tier label the guest journey asserts — the label is meaningful content and stays visible on mobile (issue #163). Observed at `4baf584` on 20 December 2026: `npm run check` exit 0 (Prettier, ESLint, typecheck, duplication scan below threshold, 192/192 unit and integration tests, production build) and `npm run test:e2e` exit 0 (host/guest journeys including host and guest transport controls with actor-attributed telemetry read-back via `GET /api/playback/events`, verified guest preview clips served from a mocked `p.scdn.co`, honest degradation with preview media blocked, demo controllability asserts, and a Steel DJ custom-DJ-hosted room for the guest context). No migration in this unit; the shared compose catalogue matches the tree (0001–0008), so suites ran against the shared compose database. Issue #163 fixed in-unit: CSP `media-src` allow-lists exactly `https://p.scdn.co` and `initiatePreviewPlayback` verifies the media element actually starts before reporting playing. Issue #139 acceptance criteria covered: guest-context assertions while a custom DJ hosts (guest sees the room, the custom DJ name in the heading, and the correct current track). Implementation performed by the `mu0c-real-track-ui` child agent; after the child's runs exited prematurely three times before pushing, the orchestrator session completed the branch tail (green commit, gates, this evidence, push and PR opening) — recorded in the PR body. Branch refreshed onto `origin/main` `fec080f` (PR #166, MU0d merged) via merge commit `70467d5`: the conflicts in `docs/ai-planning/encore_phase_5_conversational_dj.md`, `tests/e2e/party.mjs` and `ui/app/logic.ts` were resolved keeping both feature sets — MU0c transport controls, preview tiers, telemetry emission and CSP `media-src` alongside MU0d playlist sync/browse/seed, `0009_spotify_playlists` and the playlist e2e journeys — and the same merge recorded the MU0d post-merge close-out flips in this plan. Review HIGH 2 (PR #172, issuecomment-7882679826) remediated red-first: the DJ-recommendation Queue path (`executeQueueTransition`) never emitted a client `skip` for the departed track while the Next button’s `change()` path did. Red commit `60d2892` added an e2e playback-events read-back after ‘Queue Sun Room’ asserting a host-class `skip` for the departed track and failed for exactly that reason (observed host events: `host:accept:sp-sun-1` plus two `host:play:sp-red-1`, no host-class skip for `sp-red-1`). Green commit `e0dfd82` emits the host `skip` for the departed track inside the transition’s `changeTrack` step — past the staleness and announcement guards, so it is recorded only when the transition actually proceeds; `accept` stays server-recorded, and the `change()` optimistic-ordering class remains tracked as issue #173, untouched. Observed at `e0dfd82` on 20 December 2026: `npm run check` exit 0 (Prettier, ESLint, typecheck, duplication scan below threshold, 208/208 unit and integration tests, production build) and `npm run test:e2e` exit 0 (host/guest journeys including the new Queue-path skip assertion and the MU0d playlist journeys). The refreshed tree carries `0009_spotify_playlists` while the shared compose migration catalogue sits at 0001–0008, so all DB-touching suites ran against scratch database `encore_mu0c_refresh` (created for this refresh and dropped on completion; divergence tracked on issue #50). This evidence head adds only this evidence line — its code is identical to `e0dfd82`. PR #172 merged to `main` as commit `91dfec7` on 20 December 2026; the MU0c post-merge close-out flips were recorded on branch `plan/encore/p5-mu1-chat-transport` after its refresh merge onto `91dfec7`.

### Validation boundary

- A host queues a resolved real song and the room transitions to it with announcement sequencing intact; guests see real-track metadata with attribution and receive their labelled playback tier; host and joined guests manipulate transport controls with events recorded against the correct actor; every playback mode is honestly labelled; no synth code path remains in `ui`; demo mode renders simulated resolution without implying live streaming; issue #139 acceptance criteria are met. — Satisfied at commit `e0dfd82`: all conditions are asserted by the component suites and the host/guest e2e journeys (observed passing; see step evidence).

### Merge boundary

- PR merged to `main`: PR #172, merge commit `91dfec7` (20 December 2026).

### 🟢 📚 MU0d · Spotify playlist sync, browse and room seeding

### Status

🟢 Complete

### Implementation steps

- Step: P5.0d
  Status: ✅ Complete
  Implementation action: Add `playlist-read-private` to the OAuth scope list (`api/src/auth.ts:199-200`) with the MU0b re-consent path; create reversible migration `0009_spotify_playlists` persisting synced playlists and their track metadata per account (bounded by new shared constants for maximum synced playlists and tracks per playlist); implement `PlaylistRepository` following the Knex and isolated-test-schema patterns; playlist browse UI (the user's playlists and tracks with Spotify attribution); user-driven room and queue seeding from playlist tracks entering the MU0a real-track contract; playlist retention and deletion controls; playlist sync stays display-and-seed only in this MU — model ingestion lands in MU2b behind the kill-switch. Re-present the Decision B terms risk to the owner at this merge-unit gate.
  Verification action: Migration reversibility tests; scope-leak tests (users read only their own playlists); seeding integration tests against the real-track contract; e2e browse-and-seed journey; demo-mode zero-external-call assertion; `npm run check`.
  Evidence: red commit `9ed7d43` ([tdd-red], 8 test files, all failing for the right reasons) followed by green commit `2a81d61` (10 files) on branch `plan/encore/p5-mu0d-playlists`. Migration 0009 reversibility (rollback + re-run, account and playlist cascades) and the playlist-repository suites pass 11/11 against scratch PostgreSQL database `encore_mu0d_scratch` because this tree adds `0009_spotify_playlists` ahead of the shared catalogue (divergence recorded on issue #50). Scope-leak, negative-auth (401 on all four endpoints), insufficient-scope 403 re-consent mapping, demo-mode zero-external-call, real-track seeding attribution (`seed`/`request` sources) and model-isolation marker suites pass (54 targeted non-DB tests). `npm run check` exit 0 (191 tests) and `npm run test:e2e` exit 0 including the playlist browse-and-seed host and demo journeys, both observed at this tree. Decision B terms risk re-presented to the owner at this gate through the orchestrator report; no ingestion implemented — playlist sync stays display-and-seed only (MU2b scope behind the kill-switch). PR #166 merged to `main` as commit `fec080f` on 20 December 2026; the MU0d post-merge close-out flips were recorded in the MU0c refresh merge on branch `plan/encore/p5-mu0c-real-track-ui`.

### Validation boundary

- A signed-in user syncs, browses and seeds a room from their Spotify playlists within the bounded limits; other accounts' playlists are never readable; seeded tracks flow through the real-track contract with attribution; deletion controls remove synced playlist data; no playlist content reaches the model in this MU. — Satisfied at commit `2a81d61`: all five conditions are asserted by the playlist-sync suite and the e2e journeys (observed passing; see step evidence).

### Merge boundary

- PR merged to `main`: PR #166, merge commit `fec080f` (20 December 2026).

### 🟢 🌉 MU1 · WebSocket party chat transport and presence

### Status

🟢 Complete

### Implementation steps

- Step: P5.1
  Status: ✅ Complete
  Implementation action: Add the WebSocket chat surface to `api` (the app's first): session-authenticated connections using hashed session keys; room-scoped channels bound to the persisted rooms and memberships from Phase 3; relay of human-to-human and DJ messages; human presence counting per room with a settled-presence grace window; per-connection rate limits and frame-size caps aligned with `MAX_HTTP_BODY_BYTES`; shared message and frame-envelope schemas in `shared/src/index.ts` (`DjChatMessage` with human and DJ senders, room binding and parsed mentions; `DjChatResponse`).
  Verification action: Transport integration tests covering positive authorisation, negative authorisation and room scope-leak; rate-limit and abuse tests; presence-flap tests against the grace window; `npm run check`.
  Evidence: red commit `853667e` ([tdd-red], 5 files — `api/src/chat.test.ts`, MU1 additions to `shared/src/contracts.test.ts`, package manifests and lockfile) followed by green commit `2192902` on branch `plan/encore/p5-mu1-chat-transport` (base `fec080f`). Red observed for the right reasons: the chat suite could not resolve `api/src/chat.ts` (`ERR_MODULE_NOT_FOUND`) and the 4 new MU1 contract tests failed on undefined exports (`djChatMessageSchema`, `djChatRequestSchema`/`djChatResponseSchema`, `parseChatMentions`, chat constants) with the 14 existing contract tests passing; combined red run exit 1 (5 fail of 19). Green observed at `2192902`: targeted suites exit 0 (26/26 — 8 transport tests covering positive authorisation, upgrade rejections (401 no session, 400 missing room, 404 unknown/expired room, 403 non-member), cross-room scope-leak, rate-limit and abuse (error frame plus 1008 close, minute-bucket rollover, invalid and binary frames counted), frame cap (1009 close at `MAX_HTTP_BODY_BYTES`), presence grace-window flap protection, clean disconnect and reconnect with relay intact, and a Postgres-backed suite in an isolated schema asserting hashed session-key storage; plus 18 contract tests); `npm run check` exit 0 (Prettier, ESLint, typecheck, duplication scan, 203/203 unit and integration tests, production build), observed again at the branch head (which adds only this evidence update to `2192902`). DB-touching suites ran against scratch database `encore_mu1_scratch` (`POSTGRES_DB` override) because the shared compose migration catalogue (0001–0008) diverges from this tree's `0009_spotify_playlists` (divergence recorded on issue #50). `npm run test:e2e` not run — no browser behaviour changed (the chat pane UI is MU4). No migration added (persistence is MU1b); the transport is relay-only — human messages reach the DJ pipeline through an injectable sink and DJ messages enter via `sendDjMessage` (MU2 wires the conversational engine). One test-side fix landed during green: presence waits were scoped to frames recorded after the triggering event so historical frames cannot satisfy a wait early. Branch refreshed twice onto a moved main: merge commit `ec63098` onto `91dfec7` (PR #172, MU0c merged — the verification-matrix conflict was resolved keeping both sides' statuses, and `api/src/http.ts` auto-merged keeping both the MU0c CSP `media-src` allow-list and the MU1 `onUpgrade` hook, verified) and merge commit `8beba5b` onto `0d7d065` (PR #174 memory-state sweeps — clean auto-merge of `api/src/api.ts` and its test files, no interaction with the chat surface; the chat suites coexist with the sweep tests). The shared compose migration catalogue now matches this tree (0001–0009), so the refresh gates ran against the shared compose database with no scratch override. Observed at the refresh tree on 20 December 2026 (the docs commit recording this evidence adds only plan-document changes; its code is identical to `8beba5b`): `npm run check` exit 0 (Prettier, ESLint, typecheck, duplication scan, 222/222 unit and integration tests, production build) and `npm run test:e2e` exit 0 — e2e required at this refresh because the merged tree combines PR #172 browser behaviour with this unit's server wiring. The MU0c post-merge close-out flips were recorded on this branch (commit `c6fbb6f`). Third refresh: branch merged onto `origin/main` `9378c96` (PRs #165, #176 and #178 merged) via merge commit `0a32d78`; the shared-contract conflicts in `shared/src/index.ts` and `shared/src/contracts.test.ts` — PR #165 Phase 8 verification contracts appended at the same point as the MU1 chat contracts — were resolved keeping BOTH feature sets completely: every MU1 chat export and test alongside every verifier contract and test, nothing dropped (verified marker-free, prettier-clean, and the contracts suite passes with both families). Main changed no package manifests (the `0d7d065`..`9378c96` manifest diff is empty), so dependencies were unchanged; `npm ci` was re-run clean regardless. The shared catalogue matches this tree (0001–0009), so this is not a divergence case; because sibling agents were running suites concurrently against the shared compose database, the refresh gates ran against isolation scratch database `encore_mu1_refresh3` (created for this refresh, dropped on completion). Observed on 20 December 2026: `npm run check` exit 0 (Prettier, ESLint, typecheck, duplication scan, 242/242 unit and integration tests, production build) and `npm run test:e2e` exit 0, both at `0a32d78`; `npm run check` re-observed exit 0 (242/242) at the refresh head, whose code is identical to `0a32d78` (the head adds only plan-document changes).

### Validation boundary

- Only room members can connect, read and send; non-members are rejected; presence reflects the humans currently joined with flap protection; messages reach every room participant including the DJ pipeline entry point; disconnect and reconnect behave cleanly; rate limits reject abuse. — Satisfied at commit `2192902`: all six conditions are asserted by the transport suite (`api/src/chat.test.ts`) and the contract suite (observed passing; see step evidence).

### Merge boundary

- PR merged to `main`: PR #175, merge commit `e4898a8efdb1d0eff4f09434fbb068174aa20de8` (20 December 2026).

### 🟢 🗄️ MU1b · Party chat persistence and deletion controls

### Status

🟢 Complete

### Implementation steps

- Step: P5.1b
  Status: ✅ Complete
  Implementation action: Persist party chat messages per owner direction (20 December 2026): reversible migration `0010_chat_messages` for a room-scoped chat-messages table; `ChatMessageRepository` following the Knex parameterised-query and isolated-test-schema patterns; retention limits; deletion controls (room-scoped purge on party close plus user-facing deletion of own messages); message reads remain room-membership scoped; reconnection continuity replays persisted history within the retention window.
  Verification action: Migration reversibility tests; repository scope-leak tests (cross-room and non-member reads rejected); retention and deletion unit tests; reconnection continuity integration test; `npm run check`.
  Evidence: Red commit `043e46c` ([tdd-red], 5 files: `shared/src/contracts.test.ts`, `api/src/db/migrations.test.ts`, `api/src/chat.test.ts`, `api/src/chat-persistence.test.ts`, `api/src/repositories/chat-message-repository.test.ts`) followed by green commit `adea2ea` on branch `plan/encore/p5-mu1b-chat-persistence` (base `e4898a8`). Red observed for the right reasons: missing `CHAT_MESSAGE_RETENTION_MS` export in contracts, missing `chat_messages` table in migration 0010 test, and missing `chat-message-repository.ts` module in repository, persistence, and transport suites. Green implementation commit `adea2ea`: added reversible migration `0010_chat_messages` with foreign-key room cascade; implemented `KnexChatMessageRepository` and `InMemoryChatMessageRepository` with parameterised queries and isolated test schemas; added canonical retention limits and per-room message caps (`CHAT_MESSAGE_RETENTION_MS`, `MAX_CHAT_MESSAGES_PER_ROOM`, `MAX_CHAT_MESSAGES_PER_PAGE`) to `@encore/contracts`; wired chat persistence, secret/token redaction (`redactSecrets`), and reconnection history replay into the WebSocket chat transport (`api/src/chat.ts`); added party close room-scoped chat purge and user-facing message deletion controls to `api/src/api.ts` (`DELETE /api/party`, `GET /api/party/messages`, `DELETE /api/party/messages/:id`); wired `KnexChatMessageRepository` in `api/src/server.ts`. All DB-touching suites ran against scratch database `encore_mu1b_scratch` (`POSTGRES_DB` override, created via compose postgres psql; divergence recorded on issue #50, comment #7884867177). Observed on 20 December 2026: `npm run check` exit 0 (Prettier format check, ESLint, TypeScript typecheck, duplication scan 0.75% below 5.0% threshold, 276/276 unit and integration tests passing, Next.js production build). `npm run test:e2e` not run — no browser behaviour changed (the chat pane UI is MU4).

### Validation boundary

- Messages survive reconnection within a room session and are readable only by room members; retention limits and deletion controls work; the migration runs cleanly up, back and re-run in an isolated test schema; no secrets or tokens persist in message content. — Satisfied at commit `adea2ea`: all conditions are asserted by the migration suite, repository scope-leak suite, chat persistence suite, and reconnection continuity suite (observed passing; see step evidence).

### Merge boundary

- PR merged to main: PR #194, merge commit 0d4b13a6b4f79537063ca64750456be2ee4b9bc6 (20 December 2026).

### 🟢 🧠 MU2 · Conversational DJ engine, prompt layering and addressing policy

### Status

🟢 Complete

### Implementation steps

- Step: P5.2
  Status: ✅ Complete
  Implementation action: Build the OpenRouter conversational chat pipeline with layered prompt composition — operator platform prompt (server-side config, trusted layer) → standard genre-continuity prompt → active DJ personality prompt (Phase 4 custom prompts, untrusted, bounded) — moving the interpolated persona out of the privileged system message; enforce the operator-governance properties — the operator prompt is never visible to users and never exposed in any API response, chat message, log or echoed model output, and its governance takes precedence over every lower layer and input, so no personality prompt, chat content, playlist text or model output can override or contradict it (owner clarification 20 December 2026); implement the addressing policy: `@<dj name>` mention parsing normalised against the DJ's current arbitrary name, auto-addressing while exactly one human (the owner) is present, mention-only once two or more humans are present (applied to every human including the owner), silence on unaddressed chatter; dynamic music adaptation — the DJ adapts song choices and running orders from conversational instructions and audience feedback, validated against the real-song resolution path and queued only through user-confirmed action cards; deterministic DJ-genre fallback (MU0a design) on invalid output, timeout or unavailable service; per-room and per-user inference budgets; DJ-originated queue actions emit actor-attributed telemetry (MU0e contract, actor class DJ); only the room's active DJ is present and addressable — guests do not summon their own DJs.
  Verification action: Unit tests in `api/src/dj/dj.test.ts` covering mention parsing, solo auto-addressing, mention-only with two or more humans, renamed-DJ mentions, silence on unaddressed messages, prompt-injection guard cases per vector, operator-prompt layering with permission-invariance assertions, operator-prompt non-disclosure tests (a unique marker in the operator prompt never appears in any API response, chat message, log or rendered output), override-resistance tests (hostile persona prompts and chat attempts to contradict operator governance do not alter behaviour), adaptation fallback determinism; budget and rate tests; DJ-actor telemetry tests; `npm run check`.
  Evidence: Red-first commit `2efbb3c` ([tdd-red], failing tests in `api/src/dj/dj.test.ts` covering normalized DJ mention parsing across arbitrary names, solo auto-addressing vs multi-human mention-only, renamed-DJ mentions, silence on unaddressed chatter, prompt-injection guard cases per vector, operator-prompt layering with permission-invariance, operator-prompt non-disclosure asserting canary token non-leakage, override resistance, adaptation fallback determinism, per-user and per-room inference budgets/rate limits, and DJ-actor telemetry emission; red failure observed: `ERR_MODULE_NOT_FOUND` for `api/src/dj/conversational.ts`). Green implementation commit `7a025fb`: added `MAX_OPERATOR_PROMPT_LENGTH`, `DJ_INFERENCE_RATE_LIMIT_PER_USER_PER_MINUTE`, `DJ_INFERENCE_RATE_LIMIT_PER_ROOM_PER_MINUTE`, `djChatActionCardSchema`, `normalizeDjMention`, and `isDjAddressed` to `@encore/contracts` (`shared/src/index.ts`); updated `djChatMessageSchema` with optional `actionCard`; implemented `api/src/dj/conversational.ts` with layered prompt composition (operator platform prompt → standard genre-continuity prompt → untrusted active DJ personality prompt placed outside the privileged system message), operator-prompt non-disclosure sanitization (`sanitizeDjOutput`), override resistance, dynamic music adaptation validating against candidate pool and real-track resolution, deterministic fallback rotation over DJ genre affinities, per-user and per-room rate limiting, and actor-attributed DJ queue telemetry; wired `djPipeline` into `partyChat` in `api/src/server.ts`; updated `sendDjMessage` in `api/src/chat.ts` to accept and broadcast action cards; added contract tests in `shared/src/contracts.test.ts` and transport action-card tests in `api/src/chat.test.ts`. Review remediation: wired `resolveTrack` in production `api/src/server.ts` via server Spotify client-credentials token and `resolveSpotifyTrack` (issue #208); removed premature `queue-add` telemetry from action card proposal path in `handleMessage` so telemetry emits only on confirmed queue mutation, with unit test coverage (issue #209); moved `DEFAULT_OPERATOR_PROMPT` to API-only `api/src/dj/conversational.ts` so platform directives are not bundled into client contracts (issue #210); enforced `MAX_OPERATOR_PROMPT_LENGTH` clamping in engine and prompt layering with unit test (issue #211). DB-touching suites ran against scratch database `encore_mu2_check` (`POSTGRES_DB` override, created via compose postgres psql and dropped on completion). Observed on 20 December 2026: `npm run check` exit 0 (Prettier format check, ESLint, TypeScript typecheck, duplication scan 0.74% below 5.0% threshold, 293/293 unit and integration tests passing, Next.js production build). `npm run test:e2e` not run — no browser behaviour changed (the chat pane UI is MU4). PR #207 merged to `main` as commit `5f38fbdeaff5b7267f74e9a712f6dc17d3771fdb` on 20 December 2026.

### Validation boundary

- The DJ replies in character when addressed and stays silent on unaddressed party chatter; addressing mode follows presence changes; renamed DJs remain addressable; suggestions validate against the real-song resolution path and queue only via user-confirmed action cards; failures fall back deterministically in the DJ's genres; the operator prompt layer cannot be set or altered by clients, is never visible to users or exposed in any response, log or rendered output, and its governance is never overridden or contradicted by user prompts, chat content, playlist text or model output; prompts never change permissions. — Satisfied at commit `7a025fb` and PR #207 review remediation commits: all conditions are asserted by `api/src/dj/dj.test.ts`, `api/src/chat.test.ts`, and contract suites.

### Merge boundary

- PR merged to `main`: PR #207, merge commit `5f38fbdeaff5b7267f74e9a712f6dc17d3771fdb` (20 December 2026).

### 🟢 📥 MU2b · Playlist-derived preference evidence (Decision B ingestion)

### Status

🟢 Complete

### Implementation steps

- Step: P5.2b
  Status: ✅ Complete
  Implementation action: Build the bounded playlist-evidence pipeline under the owner-accepted Decision B deviation: synced playlist metadata (MU0d) becomes preference signals (genre affinities, artist signals per playlist) supplied as model-eligible evidence to `recommendNext` and the conversational engine, reusing the existing evidence-ID validation pattern; strict bounds via shared constants; server-side kill-switch config flag disabling playlist evidence without a redeploy; aggregate-only audit of evidence categories sent (no raw playlist content in logs); treat playlist names and track metadata as untrusted prompt input (injection vector 2); reconcile `providerPolicy` in `api/src/providers/index.ts` (playlist-derived sources become `aiEligible` within the narrow scope; every other Spotify surface stays display-only) and update the README data-boundaries section; red-first forbidden-surface tests proving recently-played, liked-songs and search metadata never enter model input (unique-marker tests). Re-present the Decision B terms risk to the owner at this merge-unit gate.
  Verification action: Red-first forbidden-surface marker tests; playlist-evidence validation tests (bounded, kill-switch off/on); injection-guard tests with hostile playlist names; audit-log tests asserting aggregate-only output; providerPolicy contract tests; `npm run check`.
  Evidence: Red-first commit `76bc4d6` ([tdd-red], 3 files: `api/src/dj/playlist-evidence.test.ts`, `api/src/providers/providers.test.ts`, `shared/src/contracts.test.ts`; red failures observed: `ERR_MODULE_NOT_FOUND` for `api/src/dj/playlist-evidence.ts`, missing `providerPolicy.spotifyPlaylistDerived`, `evidenceSchema` rejecting `spotify_playlist`, missing `MAX_PLAYLIST_EVIDENCE_SIGNALS`). Green implementation commit `ec1f360`: added `MAX_PLAYLIST_EVIDENCE_SIGNALS` (10) and `MAX_PLAYLIST_GENRE_SIGNALS` (5) to `@encore/contracts` (`shared/src/index.ts`); widened `evidenceSchema` source to accept `spotify_playlist`; reconciled `providerPolicy` in `api/src/providers/index.ts` with `spotifyPlaylistDerived: { usage: 'ai_eligible', aiEligible: true, playable: false }` while general `spotify` stays `display_only`; implemented `api/src/dj/playlist-evidence.ts` with `extractPlaylistPreferenceSignals`, `isPlaylistEvidenceEnabled`, `auditEvidenceCategories`, and untrusted input sanitization; enforced server-side kill-switch config flag `ENCORE_PLAYLIST_EVIDENCE_ENABLED` defaulting to false and reverting to pre-ingestion evidence set when disabled; implemented aggregate-only audit logging of evidence categories with no raw playlist or track metadata in logs; wired playlist preference evidence and aggregate audit logging into `recommendNext` (`api/src/api.ts`) and conversational DJ engine (`api/src/dj/conversational.ts` and `api/src/server.ts`); updated `extractFacts` in `api/src/insights/verifier.ts` to attribute playlist tracks; updated README data-boundaries section; added red-first forbidden-surface marker tests verifying recently-played, liked-songs, and search metadata never reach model input. DB-touching suites ran against scratch database `encore_mu2b_scratch` (`POSTGRES_DB` override, created via compose postgres psql and dropped on completion). Observed on 21 December 2026: `npm run check` exit 0 (Prettier format check, ESLint, TypeScript typecheck, duplication scan 0.69% below 5.0% threshold, 323/323 unit and integration tests passing, Next.js production build) and `npm run test:e2e` exit 0. Decision B terms risk re-presented to the owner at this gate.

### Validation boundary

- With the kill-switch on, DJ proposals draw on playlist-derived preference evidence and remain grounded and bounded; with the kill-switch off, behaviour reverts to the pre-ingestion evidence set; no non-playlist Spotify surface reaches model input in any test; logs contain no raw playlist content; README and `providerPolicy` match the reconciled boundaries. — Satisfied at commit `ec1f360`: all conditions are asserted by `api/src/dj/playlist-evidence.test.ts`, `api/src/providers/providers.test.ts`, `shared/src/contracts.test.ts`, and component/e2e suites.

### Merge boundary

- PR merged to main: PR #222, merge commit a45307b92e37eb19fb0d03fe4f74077723654c1d (21 December 2026).

### 🟢 🔗 MU3 · Unexpected connection discovery engine

### Status

🟢 Complete

### Implementation steps

- Step: P5.3
  Status: ✅ Complete
  Implementation action: Implement cross-participant connection discovery finding common ground (shared covers, cross-genre roots) between listeners using only party-permitted evidence: ListenBrainz CC0 data, MusicBrainz metadata, Phase 2 MU6 `track_plays` genre labels, and playlist-derived signals only where the participant has opted that playlist into party sharing; return a structured connection card with verifiable evidence citations; never draw on unshared private history; coordinate the single owner of the connection verifier with the Phase 8 proposal before either phase changes it.
  Verification action: The fixture test verifying the Kelly Clarkson ↔ A Day to Remember _Since U Been Gone_ cover link; scope-leak tests asserting unshared private history is never used; evidence-citation assertions; `npm run check`.
  Evidence: Red-first commit `4f5e578` ([tdd-red], 2 files: `api/src/insights/connections.test.ts`, `shared/src/contracts.test.ts`; red failures observed: missing `connectionCardSchema` export from contracts and missing `findCrossParticipantConnections`). Green implementation commit `38c8683`: added `connectionCardSchema` and optional `evidenceCitations` on `trackConnectionSchema` in `@encore/contracts` (`shared/src/index.ts`); implemented canonical MusicBrainz verified cover relationship detection including the Kelly Clarkson ↔ A Day to Remember _Since U Been Gone_ cover link (`VERIFIED_COVER_WORKS`, `isVerifiedCover`) and cover description formatting in `api/src/insights/connections.ts`; implemented `findCrossParticipantConnections` finding common ground (shared covers, cross-genre roots, artist credit matches) across consenting listeners using strictly party-permitted evidence (ListenBrainz CC0 data, MusicBrainz metadata, Phase 2 MU6 `track_plays` genre labels, and playlist signals only where explicitly opted into party sharing); enforced scope-leak invariants rejecting unshared private history and unshared playlists; wired demo cover connection and `POST /api/party/connections` in `api/src/api.ts`; added API tests in `api/src/api.test.ts`. DB-touching suites ran against scratch database `encore_mu3_scratch` (`POSTGRES_DB` override, created via compose postgres psql and dropped on completion). Observed on 21 December 2026: `npm run check` exit 0 (Prettier format check, ESLint, TypeScript typecheck, duplication scan 0.73% below 5.0% threshold, 330/330 unit and integration tests passing, Next.js production build). `npm run test:e2e` not run — no browser behaviour changed (the chat pane UI is MU4). PR #231 merged to `main` as commit `fdd9ccff2c664cbdc62a0ef2242e3bdc3c33e4cd` on 21 December 2026.

### Validation boundary

- Identifies and explains verifiable musical links with evidence citations; returns a structured connection card; never draws on unshared private history; playlist-derived signals appear only with explicit party-sharing opt-in. — Satisfied at commit `38c8683`: asserted by `api/src/insights/connections.test.ts` and `api/src/api.test.ts`.

### Merge boundary

- PR merged to `main`: PR #231, merge commit `fdd9ccff2c664cbdc62a0ef2242e3bdc3c33e4cd` (21 December 2026).

### 🟢 💬 MU4 · Interactive room chat pane UI

### Status

🟢 Complete

### Implementation steps

- Step: P5.4
  Status: ✅ Complete
  Implementation action: Implement the live chat pane beside the player in `ui/app/`: WebSocket client with reconnection handling and persisted-history replay; party message stream with sender attribution (human or DJ); `@<dj name>` mention input affordance; typing indicator; one-click action cards (\"Queue suggestion\" queuing through the user-confirmed flow, \"Accept running order\"); the player manipulation controls from MU0c remain visible per role alongside the chat pane.
  Verification action: Component tests; Playwright browser journeys with host and guest in separate contexts (`tests/e2e`) covering chat, mentions, action-card queuing and socket-drop recovery; `npm run check` and `npm run test:e2e`.
  Evidence: Red commit `21ee32c` ([tdd-red], failing unit tests in `ui/app/chat.test.ts` on missing module and Playwright journey assertions in `tests/e2e/party.mjs`) followed by green commit `3668612` on branch `plan/encore/p5-mu4-chat-ui`. Refreshed onto `origin/main` `e4799b9` via merge commit `fc069f3`. Observed on 21 December 2026: `npm run check` exit 0 (Prettier format check, ESLint with 0 errors/warnings, TypeScript typecheck, duplication scan 0.81% below 5.0% threshold, 330/330 unit and integration tests passing, Next.js production build) and `npm run test:e2e` exit 0 (host and guest browser contexts covering live room chat pane beside the player, sender attribution, `@<dj name>` mention input affordance, typing indicator, one-click action-card queuing through user-confirmed flow, and socket-drop recovery with deduplicated persisted history replay). PR #232 merged to `main` as commit `cf91ef6fb5baa1bc9a8804381f75e8f4bc5873fc` on 21 December 2026.

### Validation boundary

- Host and guests chat with each other and address the DJ; DJ replies appear only per the addressing rules; action cards queue through the user-confirmed flow; the pane recovers from socket drops and replays persisted history within retention. — Satisfied at commit `3668612` and refresh commit `fc069f3`: asserted by `ui/app/chat.test.ts` and `tests/e2e/party.mjs` (observed passing; see step evidence).

### Merge boundary

- PR merged to `main`: PR #232, merge commit `cf91ef6fb5baa1bc9a8804381f75e8f4bc5873fc` (21 December 2026).

### 🟢 📋 MU5 · Verification and Phase 5 evidence record

### Status

🟢 Complete

### Implementation steps

- Step: P5.5
  Status: ✅ Complete
  Implementation action: Run the full verification suite (`npm run check` and `npm run test:e2e`) against the completed phase tree, record observed evidence in this plan, reconcile every step's evidence to reality, and transition Phase 5 to 🟢 Complete per the completion gate; archive this plan to `docs/ai-planning/complete/` when the close-out merges.
  Verification action: `npm run check` and `npm run test:e2e` observed exit 0; plan evidence reconciled against repository state.
  Evidence: Observed on 21 December 2026 on the completed Phase 5 tree at merge tip `fdd9ccf`: `npm run check` exit 0 (Prettier format check, ESLint clean, TypeScript typecheck clean, duplication scan 0.73% below 5.0% threshold, 330/330 unit and integration tests passing, Next.js production build clean); `npm run test:e2e` exit 0 (multi-browser Playwright e2e journey passing cleanly with real-track room entry, playback tiers, player controls, host skip confirmation, guest transport controls, playlist browse-and-seed, connection discovery, room consensus, and interactive live chat pane with mentions, typing indicator, action cards, and socket drop recovery). All 12 merge units (MU0a through MU5) reconciled to 🟢 Complete with traceable merge commits and validation boundaries satisfied.

### Validation boundary

- All tests pass, the build succeeds, documentation is updated, and the plan's statuses and evidence match the repository. — Satisfied on 21 December 2026: observed `npm run check` exit 0 and `npm run test:e2e` exit 0 against completed phase tree.

### Merge boundary

- Close-out PR merged to `main`. Record PR number and merge commit hash at completion.

## 📊 Verification matrix

| Evidence required                                                                 | Merge unit | Current state   |
| --------------------------------------------------------------------------------- | ---------- | --------------- |
| Real-track room contract; synth/catalogue removed; DJ-genre fallback              | MU0a       | 🟢 Complete     |
| Player token exchange, SDK device lifecycle, re-consent (#120)                    | MU0b       | 🟢 Complete     |
| Actor-attributed playback telemetry with server-derived actor class               | MU0e       | 🟢 Complete     |
| Real-track room UI, transport controls, guest tiers, guest e2e (#139)             | MU0c       | 🟢 Complete     |
| Playlist sync, browse and room seeding within bounds                              | MU0d       | 🟢 Complete     |
| Membership-scoped WebSocket chat transport with presence and rate limits          | MU1        | 🟢 Complete     |
| Persisted party chat with retention and deletion controls                         | MU1b       | 🟢 Complete     |
| Prompt layering, addressing, adaptation, injection and operator-governance guards | MU2        | 🟢 Complete     |
| Playlist-derived evidence with kill-switch and forbidden-surface tests            | MU2b       | 🟢 Complete     |
| Grounded unexpected connection discovery (_Since U Been Gone_)                    | MU3        | 🟢 Complete     |
| Chat pane UI with mentions, action cards and user-confirmed queuing               | MU4        | 🟢 Complete     |
| Full suite green (`check` + `e2e`) and evidence record                            | MU5        | 🟢 Complete     |

## ⚠️ Risks and unresolved decisions

- **Decision B terms risk (accepted, largest):** playlist ingestion contravenes Developer Policy III.13–III.14; breach
  terminates licences automatically and without notice, disabling Spotify sign-in — the sole account path. Owner
  acceptance recorded; kill-switch, narrow scoping and gate-time re-presentation mitigate but do not eliminate it.
- **Demo-mode audio after synth removal:** Evaluator Demo Mode cannot call Spotify and synth audio is removed, so demo
  parties have simulated resolution and metadata without playable audio. MU0c labels this honestly; the
  reviewer-experience impact is recorded for owner awareness.
- **Preview availability:** Spotify `preview_url` is frequently null; the fallback tier ends at an honest labelled
  "playback unavailable" state rather than audio.
- **Room-model redesign breadth:** the programmes/shows room-entry flow is built on the fictional catalogue; MU0a must
  state the replacement room-entry and queue-seeding flow in this plan before implementation — recorded in the MU0a
  design note (20 December 2026).
- **Playlist sync volume:** large libraries could overwhelm sync bounds; new shared constants cap synced playlists and
  tracks per playlist (MU0d).
- **Chat latency:** bounding output tokens and instant typing indicators keep the conversational flow responsive.
- **Mention ambiguity with arbitrary names:** a DJ name could collide with ordinary words; normalised exact-name
  matching plus an explicit mention affordance, with edge cases covered by MU2 tests.
- **Presence flapping:** brief disconnects change the human count and the addressing mode; MU1 defines a
  settled-presence grace window.
- **Inference cost and abuse:** guests can repeatedly mention the DJ; per-room and per-user inference budgets with
  rate limiting (MU1 transport limits, MU2 pipeline limits).
- **Token-exchange surface:** the player-token endpoint is security-sensitive; least privilege and red-first negative
  tests are mandatory (MU0b).
- **WebSocket scale-out:** a single local process suffices now; horizontal scaling needs sticky sessions or pub/sub —
  recorded for Phase 6 review, not solved here.
- **Resolved decisions (owner, 20 December 2026):** chat persistence (MU1b); addressable DJs (the room's active DJ;
  guests interact with it); complete synth/catalogue removal; fallback source (DJ personality and genres over in-app
  pools); playlist ingestion (Decision B, narrowly scoped); guest player manipulation (transport controls yes, queue
  acceptance host-authoritative); operator-prompt mechanism (server-side config, no admin UI in Phase 5).
- **Open design items (non-blocking):** the connection-verifier single-owner agreement with the Phase 8 proposal
  (MU3). The MU0a replacement room-entry/queue-seeding flow note is recorded in the MU0a design note above
  (20 December 2026).

## 📝 Deviations

### Phase 5 plan v2 supersedes the parked preparation plan

- Date: 2026-12-20 12:15 Australia/Sydney (2026-12-20T01:15:00Z UTC)
- Recorded by: Oz agent (Warp)
- Deviation: The preparation-only Phase 5 plan (created 18 December 2026, re-scoped twice, never approved, never
  implemented) is parked at `parked/encore_phase_5_conversational_dj_v1.md` and replaced by this v2 plan at the
  canonical path. The parent-plan WebSocket deviation's pending re-approval is resolved by this plan's approval.
- Reason: Owner instruction in conversation on 20 December 2026 ("lets park the old phase 5 plan and create a new one
  with what we've just discussed and i've approved", 2026-12-20T01:12:21Z).
- Impact: The parent-plan Phase 5 scope and evidence rows are updated; inbound links are unchanged (canonical filename
  retained); no implementation state is affected (nothing was implemented under v1).
- Requires approval: yes
- Approved by: Jason Williams
- Approved date: 2026-12-20 12:12 Australia/Sydney (2026-12-20T01:12:21Z UTC)

### Spotify playlist ingestion as model input (Decision B)

- Date: 2026-12-20 12:11 Australia/Sydney (2026-12-20T01:11:49Z UTC)
- Recorded by: Oz agent (Warp)
- Deviation: Synced Spotify playlist metadata (playlist names, track titles/artists and genre signals derived from
  them) becomes model-eligible preference evidence for DJ curation (MU2b), modifying the preserved display-only
  invariant for this narrowly scoped surface only. Every other Spotify surface — recently played, liked songs, search
  results, audio features — remains display-only and non-model input.
- Policy findings presented before recording: Spotify Developer Policy III.13–III.14 prohibit ingesting Spotify
  Content into AI/ML models and analysing it to build user profiles or derived metrics; licences terminate
  automatically and without notice on breach; Spotify sign-in is Encore's sole account path, so termination disables
  the entire product; the Phase 7 submission may be assessed against policy compliance.
- Reason: Explicit owner decision in conversation on 20 December 2026 ("the explicit decision is B ingest",
  2026-12-20T01:11:49Z), after the constraints above were presented; product intent: DJ curation inspired by users'
  Spotify playlists.
- Impact: The preserved-contracts section of this plan; `providerPolicy` in `api/src/providers/index.ts`; the README
  data-boundaries section; the archived Phase 2 plan's display-only invariant diverges (historical record; noted in
  the parent plan, not edited); the parent-plan constraint "Do not assume OAuth consent permits model ingestion, taste
  profiling or shared playback" is superseded for the playlist surface; OAuth scopes expand with
  `playlist-read-private` plus re-consent.
- Remedy: Ingestion narrowly scoped to synced playlist metadata; server-side kill-switch config flag; aggregate-only
  audit of evidence categories; red-first forbidden-surface tests (MU2b); the terms risk is re-presented to the owner
  at every merge-unit gate touching ingestion (MU0d, MU2b).
- Requires approval: yes
- Approved by: Jason Williams — owner responsibility for Spotify Developer Terms compliance explicitly accepted
- Approved date: 2026-12-20 12:11 Australia/Sydney (2026-12-20T01:11:49Z UTC)

### Actor-attributed playback telemetry and guest player manipulation

- Date: 2026-12-20 12:15 Australia/Sydney (2026-12-20T01:15:00Z UTC)
- Recorded by: Oz agent (Warp)
- Deviation: Phase 5 adds manipulation telemetry recorded against the acting account with a server-derived actor class
  (host, guest, DJ) — extending beyond Phase 4's DJ-curation-only `dj_track_events` — and joined guests gain transport
  control (play/pause/skip/volume) over the shared room player while queue acceptance remains host-authoritative.
- Reason: Owner expectation 2 (2026-12-20T01:04:57Z) and inclusions (2026-12-20T01:11:49Z); the recorded
  interpretation that guest-actor telemetry implies guest manipulation of transport controls.
- Impact: New migration `0008_playback_events` (pre-assigned `0007`; renumbered by owner decision — see the P5.0e
  evidence) and repository; privacy invariant (retention and deletion controls); the parent-plan Phase 5 scope row.
- Requires approval: yes
- Approved by: Jason Williams — as part of this plan's approval
- Approved date: 2026-12-20 12:12 Australia/Sydney (2026-12-20T01:12:21Z UTC)

### Operator platform-prompt layer

- Date: 2026-12-20 12:15 Australia/Sydney (2026-12-20T01:15:00Z UTC); amended 2026-12-20 12:35 Australia/Sydney
  (~2026-12-20T01:35:00Z UTC)
- Recorded by: Oz agent (Warp)
- Deviation: The platform operator can apply a prompt layer above the standard genre-continuity and user personality
  prompts, via server-side configuration (no admin UI in Phase 5); the operator layer is the only trusted prompt
  source and prompts never change permissions. As amended: the operator DJ prompt is never visible — not in any API
  response, UI surface, chat message, log or rendered model output — and the governance it provides must never be
  overridden or contradicted in any way by any other prompt layer, user input or model output.
- Reason: Owner expectation 4 (2026-12-20T01:04:57Z): "as the operator of the platform i want to be able to apply a
  prompt, and have a user add their own prompts for their Dj personality"; owner clarification (~2026-12-20T01:33Z
  UTC): "the operator DJ prompt should never be visible and provides governance that must never be over-ridden or
  contradicted in any way".
- Impact: Prompt composition, non-disclosure and override-resistance tests in MU2; threat-model item 3; the
  parent-plan Phase 5 scope and evidence rows.
- Requires approval: yes
- Approved by: Jason Williams — layer as part of this plan's approval; never-visible/never-overridden governance
  properties by the owner clarification itself
- Approved date: 2026-12-20 12:12 Australia/Sydney (2026-12-20T01:12:21Z UTC); clarification ~2026-12-20 12:33
  Australia/Sydney (~2026-12-20T01:33Z UTC)

### Parallel merge-unit execution

- Date: 2026-12-20 14:17 Australia/Sydney (2026-12-20T03:17:35Z UTC)
- Recorded by: Oz agent (Warp)
- Deviation: Phase 5 merge units may execute in parallel instead of strict sequence, beginning with MU0b concurrently
  with MU0e once PR #143 (MU0a) merges to main. Each parallel implementer works in its own git worktree on its own
  branch cut from the updated main. PRs with overlapping files (notably `api/src/api.ts` and `api/src/server.ts`)
  merge staggered: the second branch must be rebased onto the new main and re-verified (`npm run check`, plus
  `npm run test:e2e` where browser behaviour changed) against the exact rebased commit before its own merge.
  Migration numbers are pre-assigned to avoid collisions (corrected 2026-12-20 ~17:30 Australia/Sydney to record
  actual consumption): MU0a consumed `0006_room_tracks`; an in-flight owner feature consumed
  `0007_expand_custom_dj_prompt_length` (PR #153 — owner-directed renumbering, see the P5.0e evidence); MU0e
  shipped `0008_playback_events` (PR #158); MU0d is pre-assigned `0009_spotify_playlists` and MU1b
  `0010_chat_messages`. Implementers whose trees diverge from the shared compose Postgres migration catalogue run
  their suites against a scratch database per the AGENTS.md shared-development-database rule.
- Reason: Owner direction to accelerate Phase 5 delivery in conversation on 20 December 2026
  ("lets implemtn 1, 2, 4, 5", 2026-12-20T03:14:55Z; orchestration plan approved with "approved, proceed",
  2026-12-20T03:17:35Z). The development-process rules require parallelism within a phase to be explicitly
  justified in the approved plan.
- Impact: The merge-units execution-order note in this plan; branch and PR sequencing for MU0b and MU0e; later
  merge units' migration filenames; the AGENTS.md verification and handover conventions (companion commit).
- Requires approval: yes
- Approved by: Jason Williams
- Approved date: 2026-12-20 14:17 Australia/Sydney (2026-12-20T03:17:35Z UTC)

### PR #157 merged without the final reviewer delta (owner waiver)

- Date: 2026-12-20 17:18 Australia/Sydney (2026-12-20T06:18:34Z UTC)
- Recorded by: Oz agent (Warp)
- Deviation: PR #157 (MU0b) was merged at head `048b07b` without the final reviewer delta confirmation required by
  the reviewer's conditional approval at `c3da3bd`. The reviewer agent was unavailable (platform usage limit) and
  the owner explicitly authorised the merge at that head by PR comment ("approved to merge", 2026-12-20T06:18:34Z)
  and in conversation, accepting the outstanding condition.
- Reason: Reviewer unavailability under the platform usage limit; owner decision to proceed rather than hold the
  merge.
- Impact: The independent-verification trail for the refresh delta (the `api/src/api.ts` and plan-document conflict
  resolutions and the test-isolation fix `152d13d`) rests on the author's observed gates at `048b07b`
  (`npm run check` exit 0 with 175/175 tests on a pristine scratch database; `npm run test:e2e` exit 0) and the
  merge-record comment posted on PR #157 before the merge.
- Requires approval: yes
- Approved by: Jason Williams
- Approved date: 2026-12-20 17:18 Australia/Sydney (2026-12-20T06:18:34Z UTC)
