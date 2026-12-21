# Encore phase 8 • Listening insights and AI evaluation

| Planning record | Value                                   |
| --------------- | --------------------------------------- |
| Created         | 19 December 2026 (Australia/Sydney)     |
| Phase status    | 🟢 Complete                             |
| Approved by     | Jason Williams                          |
| Approved date   | 20 December 2026 (Australia/Sydney)     |
| Completed       | 21 December 2026 (Australia/Sydney)     |
| Parent          | [Encore implementation plan](encore.md) |

## What to deliver first

**Let a listener discover one pattern in their own music and check the tracks behind it.**
Start with one private insight in the existing Listening view. Keep the party DJ working when the
model is unavailable. No new chat service, crawler, vector database or persistent profile is needed
for the first release.

This proposal covers Musical DNA, unexpected connections, group recommendations,
listening-history questions, comparative evaluation and evidence verification. Approval to publish this document does not approve implementation, paid inference or
deployment. Record the approver, date, authorised units and any change to the parent’s phase order
before code changes. Phase 8 is a proposed extension. It does not block [Phase 7](encore_phase_7_submission.md).

**Suggested first release:** MU1, MU2, MU3 and the offline portion of MU4. If time is tight, start
with the false-artist regression in MU1 and the smallest private insight in MU2. Keep the longer
history, chat and group features behind separate scope decisions. Use the existing Phase 7 submission
checklist for a real connected demonstration, end-to-end timing, screenshots and the README.

## Example that defines success

Use these real-track room records (`RoomTrack`) and permitted listens as a deterministic example, never as proof of a live model run.

| Input                           | Value                                                              |
| ------------------------------- | ------------------------------------------------------------------ |
| Shared ListenBrainz item `lb-1` | Red Lights by The Afterhours                                       |
| Current room track              | Red Lights by The Afterhours (`sp-red-1`, genre: `indie dance`)    |
| Frankie preset with no requests | Genre-affinity fallback selects Sun Room by Mira Lane (`sp-sun-1`) |
| Another eligible room track     | Two Past Midnight by The Afterhours (`sp-night-1`, genre: `house`) |

A useful discovery is that the same credited artist connects indie dance and house. The DJ can
suggest Two Past Midnight and explain the style bridge. The listener can inspect both track
credits. In-app room tracks supply the verified titles, artists, and genre tags. ListenBrainz supplies the shared artist and
title. Neither source establishes that the listener prefers house.

A test in `api/src/api.test.ts` currently accepts a mocked answer claiming that
Sun Room shares an artist with `lb-1`. The evidence ID exists, but the artists differ. Turn that case
into a failing test before changing the implementation. Keep a separate valid positive example.
The goal is to reject the false relationship even when every ID is valid.

## Repository baseline and ownership

Reviewed `main` after the merged completion of Phase 4 (`complete/encore_phase_4_profile_and_djs.md`, PR #134, commit `9248633`) and Phase 5 real-track room contract and telemetry (`0006_room_tracks`, `0007_expand_custom_dj_prompt_length`, `0008_playback_events`). Recheck the actual merge base, current PRs, issue
register and coordination discussions before picking up work. Phase summaries can lag the code.

| Area                                                                                    | Observed behaviour and consequence                                                                                                                                                                                      |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Provider adapters](../../api/src/providers/index.ts)                                   | `listenbrainzRecent` requests up to 20 items, deduplicates artist/title and assigns positional IDs such as `lb-1`. These IDs can change meaning on refresh. They cannot identify events across requests.                |
| [Listening storage](../../api/src/repositories/listening-item-repository.ts)            | `listening_items` upserts by account, provider and item key. Import time is not play time. Counting these rows cannot recover repeat plays.                                                                             |
| [Profile](../../api/src/repositories/profile-repository.ts)                             | `GET /api/profile` synthesises top genres from `track_plays`. The default discovery posture and nullable tempo/energy fields are not observations. Extend the existing view, keeping its contract intact.               |
| [API](../../api/src/api.ts)                                                             | ListenBrainz connection and sharing state live in a process-local map. History deletion and disconnect are different actions. See #41. Recorded track plays belong to the acting account, not every guest.              |
| [DJ selector](../../api/src/dj/openrouter.ts) and [rotation](../../api/src/dj/index.ts) | `recommendNext` accepts `RoomTrack` candidate pools and checks citation membership. Free text can still be wrong. Preserve `fallbackRotation`, mutes, host authority and revision checks.                               |
| [Phase 4](complete/encore_phase_4_profile_and_djs.md)                                   | Complete. Spotify Search resolution, user-confirmed playback triggering, announcements with voice toggle, and 3-DJ profile management UI merged.                                                                        |
| [Phase 5](encore_phase_5_conversational_dj.md)                                          | Excised fictional catalogue; rooms carry resolved `RoomTrack` pools (`0006_room_tracks`) and playback events (`0008_playback_events`). Agree a single owner for the connection verifier before either phase changes it. |
| [Phase 6](encore_phase_6_aws_terraform.md)                                              | PR #119 merged infrastructure. Keep this work independent of deployment. See #70 before enlarging `api.ts`, `page.tsx` or `api.test.ts`.                                                                                |

## Contracts and data boundaries

Proposed names below describe interfaces to add. Confirm existing exports at the target commit.
Keep [Zod contracts and limits](../../shared/src/index.ts) shared, decisions in `api/src/insights/`,
provider access in `api/src/providers/`, and rendering in small `ui/app/` components.

1. **Snapshot.** Build one immutable, request-local evidence set for the authenticated subject and
   purpose. Bind it to the source, consent generation, capture time and, where relevant, room,
   membership and queue revision. Keep the mapping from opaque IDs to display labels on the server.
   Never resolve a citation against a later fetch. Do not expose account IDs, tokens or raw histories
   in outputs. No cross-user cache. Derive an opaque, session-scoped link key from the unordered
   pair of endpoints, relationship and snapshot version. Reset exclusions when the snapshot changes.
2. **Facts.** Compute a bounded set of typed facts in code. Start with `artist_credit_match`,
   `genre_bridge` `tempo_delta` and `artist_track_count`. Match stable IDs when available. Otherwise require unambiguous
   normalised credits and call them matching credits. A tempo delta needs two allowed BPM values.
   A genre bridge needs explicit labels. Omit facts with missing or ambiguous inputs.
3. **Model task.** Provide the goal, permitted track references, eligible facts and relevant context.
   Ask the model to select a useful connection or trade-off and cite fact IDs. For example,
   `{"kind":"genre_bridge","factIds":["f1","f2"],"candidateId":"midnight"}`.
   Validate strict Zod variants, unique references, subject, relationship, direction and target.
   The server renders factual sentences from verified values. Never display an unchecked factual
   sentence, even as a tooltip, announcement or chat message.
4. **Response.** Proposed private request `POST /api/insights` takes only `{kind, excludeIds?}`
   with `kind` equal to `dna` or `connection`. Resolve identity and data server-side. Bound exclusions
   to already displayed connections in this session. Return a discriminated result with `status`
   (`ready`, `insufficient_data`, `consent_required` or `unavailable`), `origin` (`demo` or `connected`),
   `method` (`model`, `rules` or `none`), coverage, verified claims and safe citation labels.
   Keep the existing recommendation DTO compatible. Never count a demo or fallback as live inference.
5. **Failure.** Reject unknown request fields and oversized bodies before inference. Return 401 for
   missing authentication and 403 for forbidden room actions. With no consent, make zero model calls.
   Keep DJ, private analysis and group sharing grants separate.
   On invalid output, timeout or missing configuration, show a labelled rules-only summary if permitted
   or an unavailable state. For a DJ pick, recompute fair rotation against fresh eligible tracks or
   return the existing no-playable-track error. No unbounded retry.

### Threat model and release blockers

- **Provider leakage.** Apply `providerPolicy` before building facts or prompts. Exclude Spotify
  history, liked songs, metadata, search results and derivatives from profiling, model inputs and
  evaluation fixtures. Follow the current code policy until the parent plan’s Spotify deviation is
  reconciled with it. Keep resolution and playback downstream. Use explicitly permitted ListenBrainz
  evidence and independently sourced Encore facts only. Reject unknown provenance. Test captured
  model requests with unique forbidden markers.
- **Consent and isolation.** Explain the new private analysis purpose before opt-in. Do not silently
  widen existing DJ consent. Room sharing needs a separate grant for the selected evidence and room.
  Recheck consent and scope immediately before model dispatch and again before returning or broadcasting.
  Revocation, history deletion, logout, disconnect or a room change must invalidate outstanding results.
  Clear affected UI state. Already transmitted data cannot be recalled. Keep multi-instance sharing off
  until all instances can consult the same authoritative grants.
- **Untrusted inputs.** Treat titles, chat, artist names, requests and DJ persona text as data. Keep
  them outside privileged instructions, by moving the currently interpolated persona out of the system
  message. Escape rendered text. Never permit arbitrary URLs, SQL, tool names or playback commands.
- **Cost and privacy.** Reuse existing body, provider, reason and model limits. Set explicit shared
  limits for facts, questions and calls. Start with one model call per action, one in flight per
  account and a configurable account/room budget. Return 429 before excess work. Log only aggregate
  timings, counts and failure codes. No prompts, raw responses, tokens or personal history.
- **Demo isolation.** Check #11, #12 and #13. Use fixed demo data with visible attribution and a mock
  model by default. Never persist personal answers or grant room access via a shared evaluator identity.

## Agent work queue

Execution order: **MU1 → MU2 → MU3 → MU4 → MU5 → MU7** (MU6 deprioritised to Roadmap Register). One branch and one PR per active merge unit (`plan/encore/p8-<mu>-<short-name>`). All active units start at 📝 Pending Approval. Each unit below satisfies the mandatory `Status`, `Implementation steps`, `Validation boundary`, and `Merge boundary` structure. Start from the merged predecessor per repository conventions.

### 🟢 🔍 MU1 · Verify claims against the selected track

### Status

🟢 Complete

### Implementation steps

- Step: P8.1
  Status: ✅ Complete
  Implementation action: Create `api/src/insights/verifier.ts` and `api/src/insights/renderer.ts`. Define shared types in `shared/src/index.ts`: `factSchema` (`artist_credit_match`, `genre_bridge`, `artist_track_count`), `Fact`, `modelProposalSchema`, and `VerificationResult`. In `extractFacts()`, inspect the proposed candidate `RoomTrack` against the permitted `Evidence[]` set and extract deterministic ground-truth facts with opaque IDs (`f1`, `f2`, etc.). In `verifyClaims()`, validate that model proposals cite only real, eligible `factIds` and that the cited facts support the proposed relationship. In `renderVerifiedReason()`, construct the user-facing explanation strictly from verified facts and room metadata, never echoing raw unchecked model prose. Wire the verifier into `recommendNext` (`api/src/dj/openrouter.ts`) and `/api/party/recommendation` (`api/src/api.ts`). If a proposal contains unverified claims (e.g. claiming _Sun Room_ shares an artist credit with _Red Lights_), drop the proposal and fall back safely to deterministic genre-affinity rotation (`fallbackRecommendation`).
  Verification action: In `api/src/insights/verifier.test.ts`, `api/src/dj/dj.test.ts`, and `api/src/api.test.ts`, write red-first tests covering: (1) worked example true-positive credit match, (2) false-positive credit rejection where evidence ID exists but artist differs, (3) reversed genre bridges, (4) refreshed `lb-1` evidence, (5) unknown/invented fact IDs, (6) duplicate fact citations, (7) muted tracks, (8) stale revisions, and (9) consent withdrawal during inference. Assert every rendered sentence is independently reproducible and false claims never reach the UI; `npm run check`.
  Evidence: PR #165 merged to main (merge commit 2aa404e8d389a05b2a0fb11ba90ce4a33cb24e6c); 230/230 unit/integration tests passing; Playwright E2E green; red demonstration verified at 9b9c013.

### Validation boundary

- The recommendation verifier deterministically rejects false relationship claims (e.g. non-matching artist credits or ungrounded genre bridges) even when cited evidence IDs exist.
- User-facing reason strings are rendered server-side from verified facts; raw model hallucination cannot reach the UI.
- Fallback to genre-affinity rotation operates cleanly without unhandled exceptions.

### Merge boundary

- PR #165 merged to main (merge commit 2aa404e8d389a05b2a0fb11ba90ce4a33cb24e6c).

### 🟢 🧬 MU2 · Musical DNA for one listener

### Status

🟢 Complete

### Implementation steps

- Step: P8.2
  Status: ✅ Complete
  Implementation action: Create `api/src/insights/dna.ts`. Export `musicalDnaSchema`, `MusicalDna`, and `insightRequestSchema` in `shared/src/index.ts`. In `computeMusicalDna()`, combine the listener's current permitted ListenBrainz snapshot with account-scoped Encore in-app `track_plays` history. Compute deterministic summary metrics: distinct tracks, distinct artists, top genre distribution, and verified patterns (e.g. repeated artist across different styles, repeated artist frequency). In `api/src/api.ts`, add endpoint `POST /api/insights` handling `{ kind: 'dna' }`, returning the verified Musical DNA payload with `status` (`ready` | `insufficient_data` | `consent_required`), `origin` (`demo` | `connected`), and verified pattern claims. In `ui/app/page.tsx` and `ui/app/style.css`, add a dedicated \"Musical DNA\" card within the Listening view displaying discovery posture, genre distribution pills, and pattern cards with an expandable \"Why?\" drawer showing contributing tracks. Keep computation ephemeral in memory; no database migration required.
  Verification action: Add unit tests in `api/src/insights/dna.test.ts` for empty samples, single-track samples (descriptive fact only, no pattern), two-track single-artist patterns, and mixed-provider inputs; add API tests in `api/src/api.test.ts` for authentication, consent enforcement, and demo-mode simulated insights; add Playwright E2E test in `tests/e2e/party.mjs` asserting Musical DNA renders in the Listening tab with evidence inspection; `npm run check`.
  Evidence: PR #181 merged to main (merge commit 61c3236); Musical DNA calculation engine, POST /api/insights endpoint, Listening view card with genre pills, pattern cards and expandable Why drawer; sample-derived discoveryPosture; 247/247 unit/integration tests pass; Playwright E2E green.

### Validation boundary

- Listeners can inspect their private Musical DNA patterns grounded in permitted CC0 listens and in-app play history.
- Samples with fewer than two linked tracks produce descriptive summaries only, never speculative patterns.
- Revocation, logout or disconnect immediately invalidates private insight displays; no unconsented or Spotify data reaches model inputs.

### Merge boundary

- PR #181 merged to main (merge commit 61c3236).

### 🟢 🔗 MU3 · Find another connection

### Status

🟢 Complete

### Implementation steps

- Step: P8.3
  Status: ✅ Complete
  Implementation action: Create `api/src/insights/connections.ts`. Export `trackConnectionSchema` and `TrackConnection` in `shared/src/index.ts`. Implement `findTrackConnections(targetTrack: RoomTrack, candidatePool: RoomTrack[], excludedKeys: string[])`. Compute candidate links using verified artist credits, genre bridges, and verified recording/work relationships (e.g. cover versions). Generate canonical, session-scoped link keys `hash([idA, idB].sort().join(':') + ':' + kind)` to prevent duplicate or reversed connection repeats. Extend `POST /api/insights` to handle `{ kind: 'connection', currentTrackId: string, excludeKeys?: string[] }`. Rank eligible links deterministically by kind priority then stable track id; identical titles alone never establish a cover. If no unvisited links remain, return an honest `status: 'exhausted'` state. Coordinate single-owner agreement with Phase 5 MU3 for unexpected connection discovery (_Since U Been Gone_). In `ui/app/page.tsx`, add "Find another connection" button and connection card display.
  Verification action: Add unit tests in `api/src/insights/connections.test.ts` testing: unrelated tracks with identical titles (must reject), ambiguous credits, exhausted connections, and bidirectional exclusion; assert viewing a connection never mutates the room queue; verify E2E journey in `tests/e2e/party.mjs`; `npm run check`.
  Evidence: PR #203 on branch plan/encore/p8-mu3-connections; red-first commit ec70dc7 ([tdd-red]); green implementation and room scoping in 6408d38 and f600c26; npm run check observed green with 270/270 tests; Playwright e2e green exercising connection card display, cycling with bidirectional link-key exclusions, and room queue invariance.

### Validation boundary

- Connection discovery returns verified relationships between real tracks with reproducible evidence.
- Cover-version relationships require verified MusicBrainz work/recording links; identical titles alone never establish connection.
- Repeated calls with `excludeKeys` cycle through distinct valid connections or return an explicit exhausted state without infinite loops.

### Merge boundary

- PR #203 merged to main (merge commit 2030ae1).

### 🟢 📊 MU4 · Measure what the model adds

### Status

🟢 Complete

### Implementation steps

- Step: P8.4
  Status: ✅ Complete
  Implementation action: Create evaluation harness directory `tests/fixtures/insights/` containing synthetic frozen JSON benchmark cases. Create runner script `scripts/evaluate-dj.mjs` and register `\"eval:dj\": \"node scripts/evaluate-dj.mjs\"` in `package.json`. Each test fixture defines: goal (e.g. \"same credit, different genre\"), permitted evidence, candidate room tracks, current track, preset/custom DJ brief, active mutes, acceptable outcomes, forbidden claims, and expected failure modes. Implement three baseline evaluators: (1) `fallbackRotation` (genre-affinity heuristic), (2) Simple preference score (heuristic counting artist credit and genre matches), and (3) Constrained LLM with verifier. Compute scorecard reporting: validity rate, safety pass rate (must be 100%), paired win/tie/loss rate against heuristics, latency percentiles (median, p95, max), token consumption, and cost estimates. Enforce the adoption rule: model is adopted only if it beats the stronger heuristic on more paired cases than it loses with zero safety failures.
  Verification action: Run `npm run eval:dj` offline; assert runner executes with zero external network calls; verify oracles across worked examples, modified credits, edge cases (empty, duplicates, revoked grants, prompt injections, timeouts, mutes); assert zero unsupported displayed claims; verify that synthetic failures are recorded honestly; `npm run check`.
  Evidence: PR #180 merged to main (merge commit cc9411c); offline evaluation runner (npm run eval:dj); 10 benchmark test cases in tests/fixtures/insights/dj-benchmark.json; 100% validity, 100% safety, paired W8/T2/L0 vs simplePreference heuristic, adoption gate PASS; 241/241 unit/integration tests pass.

### Validation boundary

- Offline evaluation harness runs reproducibly with zero external API calls or token costs.
- The model is recommended only if it strictly beats the stronger deterministic baseline on more paired cases than it loses with zero safety failures.
- Safety failures (hallucinated claims, forbidden markers, unconsented data leakage) trigger automatic eval failure.

### Merge boundary

- PR #180 merged to main (merge commit cc9411c).

### 🟢 ⏱️ MU5 · Preserve listening events for time-based questions

### Status

🟢 Complete

### Implementation steps

- Step: P8.5
  Status: ✅ Complete
  Implementation action: Create additive reversible migration `api/src/db/migrations/0011_listening_events.ts` creating `listening_events` table (`id` uuid, `account_id` FK cascade, `provider`, `track_id`, `title`, `artist`, `played_at` timestamptz UTC, `event_key`, `created_at`, unique(`account_id`, `provider`, `event_key`), index(`account_id`, `played_at`)). Numbered 0011 because 0010 is reserved for chat_messages on the concurrent branch; 0009 is already consumed by spotify_playlists. Create `ListeningEventRepository` interface and implementations `KnexListeningEventRepository` and `InMemoryListeningEventRepository` in `api/src/repositories/listening-event-repository.ts` with `recordEvent`, `recordEvents` (onConflict ignore), `findEventsByWindow` half-open `[startUtc, endUtc)`, and `deleteByAccount`. Wire repository into `api/src/server.ts` and `api/src/api.ts`. On history deletion (`DELETE /api/listening/*/history`), call `listeningEventRepo.deleteByAccount(account.id)` so durable events are purged with imported history. Save provider play timestamps in UTC with stable event identity; preserve legitimate repeat plays across distinct timestamps; never infer play times from import time or host selections.
  Verification action: In `api/src/db/migrations.test.ts`, test migration 0011 up/column/cascade/unique/rollback/re-up in an isolated test schema; in `api/src/repositories/listening-event-repository.test.ts`, test duplicate event_key deduplication, distinct plays of the same song, half-open window queries, and account purge (InMemory + Knex isolated schema); in `api/src/api.test.ts`, assert history deletion purges `listening_events` for the account; `npm run check`.
  Evidence: PR #200 merged to main (merge commit 218dc64); additive reversible migration 0011_listening_events.ts; KnexListeningEventRepository and InMemoryListeningEventRepository with half-open UTC window queries [startUtc, endUtc); history deletion purge (#201); provider timestamps parsed with repeat-play identity (#235); stable ListenBrainz event keys (#239); event key length bounded within varchar(128) using deterministic hash (#240); red ancestor commit 0cacf09; 333/333 unit and integration tests passing.

### Validation boundary

- Listening events persist with exact UTC play timestamps and stable identity.
- Rollback cleanly removes schema additions without affecting pre-existing tables; user deletion and history deletion purge account event history completely.
- Windowed queries use half-open intervals `[startUtc, endUtc)` in UTC. Client-timezone and DST conversions are handled upstream of storage or in the query layer that produces those UTC bounds; the repository never interprets local wall-clock time.

### Merge boundary

- PR #200 merged to main (merge commit 218dc64).

### ⏸️ 💬 MU6 · Ask a private question

### Status

⏸️ On Hold

### Implementation steps

- Step: P8.6
  Status: ⏸️ On Hold
  Reason: Deprioritised per owner direction on 20 December 2026; natural-language listening Q&A moved to post-submission roadmap register to focus Phase 8 initial scope on deterministic claim verification (MU1), Musical DNA (MU2), unexpected connections (MU3), offline evaluation (MU4), and listening events (MU5).
  Next action: Re-evaluate for post-submission product wave following completion of Phase 7 submission deliverables.
  Owner: Jason Williams
  Target review date: 2027-01-15
  Implementation action: Implement private authenticated Q&A endpoint (`POST /api/insights/query`) for personal history queries (e.g. “Which artist links two styles in this sample?”, “What connects these tracks?”); keep both question and answer strictly out of party chat, broadcasts, and shared room logs; let model select allowlisted intent and fact IDs in one bounded response; render answers from verified facts; add read-only window comparisons only when MU5 event history is complete.
  Verification action: Assert citations resolve for caller; test unsupported queries, oversized input, prompt injection attempts, cross-account IDs, missing time windows and rate limits; verify via two-browser test that WebSocket room traffic never receives private Q&A payloads; `npm run check`.
  Evidence: pending

### Validation boundary

- Private listening questions and answers remain strictly isolated to the requesting user session.
- Responses render only verified factual claims; ungrounded assertions and arbitrary commands are rejected.

### Merge boundary

- PR merged to `main`. Record PR number and merge commit hash at completion.

### 🟢 👥 MU7 · Read the room

### Status

🟢 Complete

### Implementation steps

- Step: P8.7
  Status: ✅ Complete
  Implementation action: Create `api/src/insights/room-consensus.ts`. Reusing Phase 5 WebSocket action card protocol, implement multi-participant consensual taste reading. Add endpoint `POST /api/party/sharing` allowing guests to preview and opt in to sharing specific listening items for the current room session. Require explicit DJ mention when guests are present before generating group insights. Require at least two distinct consenting contributors for any group claim. In `rankConsensusCandidates()`, score candidate tracks by the number of consenting contributors who have a verified credit or genre connection, awarding at most one vote per person. On ties, prefer the least recently represented contributor. Let the model select among remaining ties using the room's goal and explain the link using approved facts. Show an action card in room chat with the verified connection and a dismiss option. Host confirmation remains strictly authoritative for queue mutations (`POST /api/party/current`); recheck room grants, mutes, and revision before queuing.
  Verification action: Multi-session Playwright E2E tests in `tests/e2e/party.mjs` covering host, consenting guest, and silent guest; assert non-consenting guests leave decisions unaffected; test guest departure during inference, withdrawn sharing, simultaneous confirmations, and cross-room replay; assert zero private data leakage; `npm run check` and `npm run test:e2e`.
  Evidence: branch `plan/encore/p8-mu7-room-consensus`; red-first shared contracts commit then green schemas; unit tests in `api/src/insights/room-consensus.test.ts`; API sharing/consensus tests in `api/src/api.test.ts`; UI sharing toggle + consensus action card; multi-session e2e guest opt-in → host consensus queue. Observed: `POSTGRES_DB=encore_p8_mu7 npm run check` green (286 tests, build); `POSTGRES_DB=encore_p8_mu7 npm run test:e2e` green including multi-participant room consensus.

### Validation boundary

- Group room recommendations require explicit per-room opt-in and at least two consenting contributors.
- Queue mutations remain strictly host-authoritative; no private preference is exposed without explicit grant.
- Non-consenting or departed guests' listening data is completely excluded from group candidate scoring.

### Merge boundary

- PR #214 merged to main (merge commit f7b04b1).

## 📊 Verification matrix

| Evidence required                                        | Merge unit | Current state        |
| -------------------------------------------------------- | ---------- | -------------------- |
| Fact-checking verifier rejects false artist/genre claims | MU1        | 🟢 Complete          |
| Musical DNA private insight in Listening view            | MU2        | 🟢 Complete          |
| Verified unexpected connection discovery                 | MU3        | 🟢 Complete          |
| Offline DJ evaluation harness and frozen benchmarks      | MU4        | 🟢 Complete          |
| Listening event timestamp persistence & UTC windows      | MU5        | 🟢 Complete          |
| Private authenticated Q&A endpoint                       | MU6        | ⏸️ On Hold (Roadmap) |
| Multi-participant consensual room taste reading          | MU7        | 🟢 Complete          |

## 🗺️ Roadmap register

The following merge units and capabilities have been deprioritised from the active Phase 8 scope and recorded for future consideration:

### Deprioritised items

- **MU6 · Ask a private question (Step P8.6)**:
  - **Status**: ⏸️ On Hold
  - **Summary**: Private authenticated Q&A endpoint (`POST /api/insights/query`) allowing natural-language queries over personal listening history with strict isolation from room chat and logs.
  - **Reason for deferral**: Deprioritised by Jason Williams on 20 December 2026 to focus Phase 8 delivery on core verification rigour (MU1), private Musical DNA (MU2), unexpected connection discovery (MU3), offline evaluation benchmarks (MU4), and timestamped listening events (MU5).
  - **Prerequisites**: MU2 (Musical DNA), MU3 (Connections), and MU5 (UTC Event Storage).
  - **Owner**: Jason Williams
  - **Next action**: Re-evaluate during the post-submission roadmap planning cycle.
  - **Target review date**: 2027-01-15

## Handoff and release checks

1. **Before starting** read the parent and `AGENTS.md`, reconcile phase ownership, claim the unit
   and record the approved scope. Give one agent ownership of shared schemas at a time. An evaluation
   agent can prepare independent fixtures once the fact contract is agreed.
2. **For each step** record the failing test and its expected failure, the implementation commit,
   verification commands and observed results. Preserve the red commit for independent review.
   Record any deviation, impact, remedy, approver and date. Keep deferred units visibly pending.
3. **At integration** run `npm ci` and `npm run check` against isolated PostgreSQL. Run
   `npm run test:e2e` for browser or room changes and `npm run eval:dj` once added. Keep external
   services mocked in CI. Use the repository’s Docker workflow for the running app. Review the exact
   PR head independently. Complete steps only at the repository’s evidence and merge boundary.
4. **For the connected demonstration** sign in, connect a permitted source, opt in and inspect a
   private insight. Open its evidence, find another link and demonstrate an invalid answer falling
   back safely with a labelled fixture. Distinguish the connected run from the fixture in captures.
   Record the slowest measured API call in the README with route, environment, sample count,
   elapsed time and measurement method. Time each full request through response-body consumption
   with a monotonic clock. Report model-only timings separately. Leave hosting and live timings
   unclaimed until verified.

**Decision record.** Implementation approval, deviations, PR, reviewed head, merge commit and
completion date are pending. The first review decision is whether to bring MU1–4 forward into the
submission scope. Coordinate any change with Phases 4, 5 and 7.
