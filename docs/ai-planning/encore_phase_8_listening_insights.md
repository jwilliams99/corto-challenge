# Encore phase 8 • Listening insights and AI evaluation

| Planning record | Value                                   |
| --------------- | --------------------------------------- |
| Created         | 19 December 2026 (Australia/Sydney)     |
| Phase status    | 🔵 Not Started                          |
| Approved by     | Pending                                 |
| Approved date   | Pending                                 |
| Completed       | Pending                                 |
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

### 📝 🔍 MU1 · Verify claims against the selected track

### Status

📝 Pending Approval

### Implementation steps

- Step: P8.1
  Status: 📝 Pending Approval
  Implementation action: Add strict fact and proposal types, a pure verifier and a server-side reason renderer; wire them into `recommendNext` and the recommendation route; separate room track pool selections from title/artist proposals; if both an ID and title are supplied, require a consistent eligible match; drop unsupported proposals and fall back safely to deterministic genre-affinity rotation.
  Verification action: In `api/src/dj/dj.test.ts` and API tests, cover the worked example in both directions, duplicate and foreign IDs, refreshed `lb-1`, invented tracks, inconsistent ID/title pairs, muted tracks, stale revisions and consent withdrawal during inference; assert every displayed fact is independently reproducible and false claims never reach the UI.
  Evidence: pending

### Validation boundary

- The recommendation verifier deterministically rejects false relationship claims (e.g. non-matching artist credits or ungrounded genre bridges) even when cited evidence IDs exist.
- Fallback to genre-affinity rotation operates cleanly without unhandled exceptions.

### Merge boundary

- PR merged to `main`. Record PR number and merge commit hash at completion.

### 📝 🧬 MU2 · Musical DNA for one listener

### Status

📝 Pending Approval

### Implementation steps

- Step: P8.2
  Status: 📝 Pending Approval
  Implementation action: Add the private insight route `POST /api/insights` and a Musical DNA section in the Listening view; combine the current permitted ListenBrainz snapshot with labelled, account-scoped Encore observations; display distinct tracks, artists, genre distribution, source and sample size; let the LLM choose one interesting pattern from verified facts; expand “Why?” to show contributing tracks; keep the first release ephemeral with no new migration.
  Verification action: Test empty, single-track, repeated and mixed-provider samples; require at least two linked tracks for a pattern; test loading, failure, revocation, demo labelling and isolation with two accounts in Playwright e2e; `npm run check`.
  Evidence: pending

### Validation boundary

- Listeners can inspect their private Musical DNA patterns grounded in permitted CC0 listens and in-app play history.
- Revocation, logout or disconnect immediately invalidates private insight displays; no unconsented or Spotify data reaches model inputs.

### Merge boundary

- PR merged to `main`. Record PR number and merge commit hash at completion.

### 📝 🔗 MU3 · Find another connection

### Status

📝 Pending Approval

### Implementation steps

- Step: P8.3
  Status: 📝 Pending Approval
  Implementation action: Generate candidate links from verified credits and in-app genre tags; let the model rank supported links for novelty and relevance; return one connection with both endpoints and verified evidence; “Find another” excludes prior links including reversed pairs; offer an explicit “no more verified connections” state; coordinate single-owner agreement with Phase 5 MU3 for unexpected connection discovery (_Since U Been Gone_).
  Verification action: Test unrelated tracks with identical titles, ambiguous artists, absent metadata, valid cross-genre links, exhausted results and injected metadata; assert viewing a link never mutates the room queue; `npm run check`.
  Evidence: pending

### Validation boundary

- Connection discovery returns verified relationships between real tracks with reproducible evidence.
- Cover-version relationships require verified MusicBrainz work/recording links; identical titles alone never establish connection.

### Merge boundary

- PR merged to `main`. Record PR number and merge commit hash at completion.

### 📝 📊 MU4 · Measure what the model adds

### Status

📝 Pending Approval

### Implementation steps

- Step: P8.4
  Status: 📝 Pending Approval
  Implementation action: Add synthetic JSON cases in `tests/fixtures/insights/`, an offline runner in `scripts/evaluate-dj.mjs` and an `npm run eval:dj` script; run offline by default using injected responses and fixed clock; record goal, permitted evidence, eligible tracks, current track, preset, requests, mutes, acceptable outcomes, forbidden claims, expected call count and expected failure mode; compare model recommendations against deterministic genre-affinity rotation and preference scoring baselines.
  Verification action: Run offline evaluation suite across worked examples, modified credits, edge cases (empty, duplicates, revoked grants, injected titles, malformed JSON, timeouts, mutes); assert zero unsupported claims and zero forbidden markers; verify paired win/loss criteria before model recommendation adoption; `npm run check`.
  Evidence: pending

### Validation boundary

- Offline evaluation harness runs reproducibly with zero external API calls or token costs.
- The model is recommended only if it strictly beats the stronger deterministic baseline on more paired cases than it loses with zero safety failures.

### Merge boundary

- PR merged to `main`. Record PR number and merge commit hash at completion.

### 📝 ⏱️ MU5 · Preserve listening events for time-based questions

### Status

📝 Pending Approval

### Implementation steps

- Step: P8.5
  Status: 📝 Pending Approval
  Implementation action: Create reversible migration `0009_listening_events.ts` and `ListeningEventRepository` (Knex + in-memory); persist provider play timestamps in UTC and stable event identity scoped by account and provider; use atomic unique constraints for overlapping pages; preserve legitimate repeat plays; mark incomplete windows explicitly; never infer play time from import time or host selections.
  Verification action: In an isolated schema, test migration up/rollback/re-up, duplicate imports, concurrent refreshes, distinct plays of same song, equal timestamps, missing timestamps, and daylight-saving window comparisons; test retention and user-directed deletion; `npm run check`.
  Evidence: pending

### Validation boundary

- Listening events persist with exact UTC play timestamps and stable identity.
- Rollback cleanly removes schema additions without affecting pre-existing tables; user deletion purges account event history completely.

### Merge boundary

- PR merged to `main`. Record PR number and merge commit hash at completion.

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

### 📝 👥 MU7 · Read the room

### Status

📝 Pending Approval

### Implementation steps

- Step: P8.7
  Status: 📝 Pending Approval
  Implementation action: Implement multi-participant consensual room taste reading reusing Phase 5 addressing rules and action cards; require explicit DJ mention when guests are present; allow participants to preview and opt in to sharing specific items for the room; require at least two distinct consenting contributors for group claims; rank candidates by contributor count with one vote per person; model breaks ties and explains shared link using verified facts; host confirmation remains authoritative for queue mutations.
  Verification action: Multi-session Playwright tests covering owner, consenting guest, and silent guest; assert non-consenting guests leave decisions unaffected; test guest departure during inference, withdrawn sharing, simultaneous confirmations, and cross-room replay; assert zero private data leakage; `npm run check` and `npm run test:e2e`.
  Evidence: pending

### Validation boundary

- Group room recommendations require explicit per-room opt-in and at least two consenting contributors.
- Queue mutations remain strictly host-authoritative; no private preference is exposed without explicit grant.

### Merge boundary

- PR merged to `main`. Record PR number and merge commit hash at completion.

## 📊 Verification matrix

| Evidence required                                        | Merge unit | Current state        |
| -------------------------------------------------------- | ---------- | -------------------- |
| Fact-checking verifier rejects false artist/genre claims | MU1        | 📝 Pending Approval  |
| Musical DNA private insight in Listening view            | MU2        | 📝 Pending Approval  |
| Verified unexpected connection discovery                 | MU3        | 📝 Pending Approval  |
| Offline DJ evaluation harness and frozen benchmarks      | MU4        | 📝 Pending Approval  |
| Listening event timestamp persistence & UTC windows      | MU5        | 📝 Pending Approval  |
| Private authenticated Q&A endpoint                       | MU6        | ⏸️ On Hold (Roadmap) |
| Multi-participant consensual room taste reading          | MU7        | 📝 Pending Approval  |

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
