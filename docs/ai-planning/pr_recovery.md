Created: 2026-12-22 11:00 Australia/Sydney\
Completed: Not completed\
Approved by: Jason Williams\
Approved date: 2026-12-22 11:02 Australia/Sydney\
Mirrors: None

# PR recovery

Jason Williams approved the original recovery draft above on 22 December 2026. The deviations below record subsequent authority for sequencing, audits, plan correction and specific scope. Revised recovery plan approval is recorded below; individual phase approvals and all other stated gates remain required before implementation. Only phase 0 documentation may proceed. No merge, deployment, CI change, rewrite, closure or branch deletion is authorised here.

## Revised recovery plan approval

Recording date: 2026-12-22 Australia/Sydney. This is the recording date, not an asserted approval date; the exact approval time is not independently available.

Jason Williams replied “approved” in chat to the explicit request to approve the revised recovery plan presented at PR #288 head `ab93f3c1906364fbbe80c6622647614a671f4583`. This is plan approval only: it does not authorise merging PR #288, deployment, CI changes, PR closure, branch deletion or waiving or bypassing any gate. Prior approvals and deviations retain their recorded scope.

## Pre-implementation gates

### Prior art and reuse

The original MU0 draft covered API, UI, shared schemas and tests before branch creation. The three read-only audits on 2026-12-22 12:30 Australia/Sydney against main 1c0e49a inform the steps below. No separate worker or MCP change identified. Extend existing repositories, DJ parsing, transport and permission checks. Keep validation, protocol types and limits central in shared/src/index.ts. The existing browser fixture duplicates DJ behaviour and uses memory, so phase 6 needs a production-wired test fixture.

Before starting **each** subsequent phase, repeat and record the prior-art check on current main across API, workers, UI, shared, MCP, tests and docs, including competing branches. Confirm observable seams below and obtain approval for additional seams or changed contracts. Refresh the threat model and record owner, time and scope before work. Stop for conflicts or missing approvals.

### Threat model

MU0 changes public Markdown only. Exclude private material and scan the diff. For subsequent phases apply SECURITY_BY_DEFAULT controls to credentials, listening history, consent, chat, identities and authoritative playback state.

- Browser → HTTP/WebSocket. Require Spotify registration even for samples, session validity, invited membership, room and account isolation and host-only privileged controls. Bound and validate identifiers, bodies and revisions. Reject forged telemetry and stale or duplicate mutations.
- API → persistence. Use parameterised Knex repositories, atomic revision checks, encrypted OAuth tokens, hashed sessions and isolated tests. Retain and purge cards with their messages. Prevent replay or races from duplicating queue entries. Only phase 4 may change schema.
- API → inference and playback. Allow authored requests and independently licensed, consented evidence only. Exclude private history, Spotify content, derived signals, account names and catalogue-enriched replies even with sharing enabled. Resolve recordings outside inference. Keep secrets server-side and out of logs. Keep playback user-controlled and invalidate delayed transitions. No broader provider permissions, commerce or infrastructure.

### Delivery and evidence

- Run one implementation child and one merge unit at a time after the preceding merge. Claim work in Discussions and on linked issues. Use isolated worktrees from updated main, one draft PR per branch under `plan/pr-recovery/` with its named unit ID. Preserve original branches and verdicts. Coordinate overlaps in shared contracts, api/src/api.ts, ui/app/page.tsx and tests/e2e/party.mjs. Update status, PR links, blockers and evidence as they change. Record material deviations and obtain re-approval first.
- Before fixes observe a failing behavioural or security regression for the intended reason in a local `[tdd-red]` commit. Follow with green in the same session. Record both SHAs, commands and outcomes. Never push red alone. Inspect the full main diff and conflict markers. Use npm ci, isolated PostgreSQL, npm run check before push and after rebases, and npm run test:e2e for phases 1–7. Verify authorisation, negative cases, hygiene and coverage. Diagnose failures before retries.
- Require CI_GATES including formatting, lint, types, duplication, tests, coverage, secret scans, SAST, dependency audit and applicable migration and supply-chain checks. Record failures, skips and unavailable checks separately. Automatic PR triggers are disabled. Missing CI blocks merge even after local success. No workflow changes.
- Commission a different-model independent reviewer on every head. Require detached verification including red evidence, relevant suites, plan chronology, overlap and posted verdict. Record minor issues and resolve blocking findings. Require green gates and explicit independent approval plus a fresh owner “Approved for merge” PR comment after the last push. Only an authorised non-author may merge. Verify acceptance, record merge SHA and reconcile issues before completion.

### Phase 1 gate record

Recorded by the Oz implementation agent for Phase 1 on 22 December 2026, against origin/main `fb62a77` (the merge of PR #288). Items are verified where read or queried in this session.

Approval: Jason Williams (owner), chat instruction 'start the feature work', 22 December 2026, 02:24Z (environment timestamp). Recorded as approval to begin Phase 1 implementation as the next phase of the approved recovery plan. The P1.1 precondition, owner confirmation of the #251 strategy, is treated as satisfied by the owner's approval of the revised plan, which records the replacement approach. This interpretation is flagged for owner confirmation in the pull request.

Basis: the 12:29 Australia/Sydney deviation above records Jason Williams's confirmation that a compliant replacement satisfies the #251 request. The chat instruction is relayed by the orchestrator; the implementation agent has not independently verified it.

Gate note (verified read-only on 22 December 2026):

- PR #288 merged at 02:18:27Z to `fb62a77`. The owner comment 'approved for merge' was created at 02:18:19Z.
- A status comment on #288 from the owner account, at head `81d30c4`, recorded that CI was disabled, the Gitleaks findings tracked in #291 were unresolved and no independent review existed at that head.
- The last independent verdict on #288 was DO NOT MERGE at `ab93f3c`. No verdict exists at `81d30c4`.
- The CI and Deploy to AWS ECS workflows are `disabled_manually`. Issue #291 is OPEN.
- Discussion #256 (01:37:38Z) states that implementation remains blocked pending plan approval and merge, including resolution of CI blocker #291. Discussion #290 (01:35:40Z) lists canonical scope approval and a fresh independent verdict as pending. Both predate the owner's merge approval. Owner confirmation that these statements are superseded is requested in the pull request.
- No separate 'Re-approved by' entry exists for the #288 deviation. Owner confirmation is requested.

Coordination (verified): discussions #290, #115, #114 and #256 were read. No claim by another agent on queue work was found. Open pull requests are #251 (on hold), #280 and #284 (drafts) and #281. Their file overlaps are tracked in #259 and must be rechecked before merge. Issues #257, #258, #259, #286, #287 and #291 are OPEN.

Prior art and reuse (searched on `fb62a77` by keyword and signature):

- Queue repository (`api/src/repositories/queue-repository.ts`): `addTrack` takes a `FOR UPDATE` lock on the room row, checks the expected revision (409), suppresses duplicates and bumps the revision atomically. `popTrack` has no lock or revision check. `InMemoryQueueRepository` mirrors these rules. No removal method exists. Decision: add `removeTrack` beside `addTrack` in both implementations, with no new repository module.
- Party routes (`api/src/api.ts`): `POST /api/party/requests` (queue add for members, revision check, `queue-add` or `request` telemetry), `POST /api/party/current` (host-only, `popTrack`) and `DELETE /api/party` (host-only). The guard `if (!isHost) return error(403, 'Host access required')` runs before parsing. No `DELETE /api/party/requests` route exists. Decision: add one route using the same guard.
- Telemetry: `playbackEventRepo.recordEvent` derives `actorClass` on the server. `playbackEventKinds` in shared has no removal kind, and `playbackEventInputSchema` accepts every listed kind from the browser. `playback_events.kind` is `string(32)` with no check constraint (`api/src/db/migrations/0008_playback_events.ts`, line 28), so no migration is needed. Decision: add `queue-remove` to the stored kinds and exclude it from the browser input schema.
- Shared contracts (`shared/src/index.ts`): `changeSchemaWithRevision` (queue add), `roomTrackSchema` (id `max(64)` literal; uri pattern without id consistency), `partySchema` and `playbackEventInputSchema`. No shared constant exists for the 64-character track identifier bound. Decision: add `MAX_SPOTIFY_TRACK_ID_LENGTH` and use it in the Phase 1 contracts.
- Providers (`api/src/providers/index.ts`): `isPlayableRoomTrack` checks the provider only. `spotifyRecent` returns recent plays without URIs. `resolveSpotifyTrack` is the only source of a Spotify URI; it requires `uri === 'spotify:track:' + id` and returns null when the match is ambiguous. Decision: a recent play becomes a room track only through the existing resolve contract, and no URI is built from a recent-play identifier.
- UI (`ui/app/page.tsx`): the Listening page renders Spotify recent plays as display-only items (lines 1366-1375). The no-room hero has a resolve-and-start form (`startParty`, lines 612-637). The guest request form (`requestTrack`, lines 683-703) posts to `party/requests`. The room queue (lines 1970-2022) has no removal control on `fb62a77`. Decision: add a host-only removal control gated by `!guest`, and add recent-play actions that reuse `resolveTrack`, `party` and `party/requests`. Pure labels go in `ui/app/logic.ts`.

Test seams (observable):

- Repositories: `QueueRepository` (Knex and in-memory implementations) and the room revision held by `RoomRepository`. Existing coverage is in `api/src/repositories/repositories.test.ts`.
- HTTP: `GET /api/party`, `POST /api/party/requests` (existing), `DELETE /api/party/requests/:trackId?revision=` (new) and `POST /api/party/playback/events` (browser input, which must reject `queue-remove`). Status codes are 400, 403, 404 and 409.
- WebSocket: no queue contract exists on `fb62a77`. Party chat is a separate WebSocket surface and is out of scope. Queue state is observed over HTTP only.
- Browser: `tests/e2e/party.mjs` host and guest contexts with mocked providers, extended for desktop and mobile viewports.

Threat model (Phase 1 surfaces):

- Browser to `DELETE /api/party/requests/:trackId`: Spotify registration and session through the existing auth path; membership through `resolvePartyRoom`; host-only before parsing (403); `trackId` bounded to 64 characters and `[A-Za-z0-9_-]`; `revision` required and checked under the room row lock (409 on mismatch, 404 when absent); one `queue-remove` event only after a successful commit; a browser-supplied `queue-remove` rejected (400).
- Browser to `POST /api/party/requests` and `POST /api/party`: the track must pass `isPlayableRoomTrack` and carry `uri === 'spotify:track:' + id`. Unselected recent plays never leave the browser. Only the selected item's title and artist go to the existing resolver.
- API to persistence: Knex parameterised queries; `FOR UPDATE` on the room row shared with `addTrack`; revision bump in the same transaction; `(room_id, track_id)` uniqueness with `onConflict` ignore; tests use isolated records.
- API to inference: queue entries remain existing room candidates. Spotify recent data must not appear in model requests, and a test will serialise the OpenRouter request after a recent-play selection.
- Retention: removal events use the existing playback event retention and the room-scoped purge on party close (`api/src/api.ts`, `DELETE /api/party`).

Contract changes, all named in the P1.1 implementation action: a new DELETE route; a new server-only `queue-remove` kind; stricter validation on queue add (identifier bound and uri-id consistency); and a new shared constant. No existing response shape changes. No migration is required; a migration need would stop the phase.

## Phase 0 — recovery plan

### Status

🟡 In Progress

### Implementation steps

- Step: P0.1 · MU0 · phase-0-MU0-plan
- Status: 🔎 Under Review
- Implementation action: Reconcile both plans, scope, approvals, dependencies, security and evidence in [PR #288](https://github.com/jwilliams99/corto-challenge/pull/288).
- Verification action: Inspect chronology and documentation-only diff, scan, run npm run check and obtain fresh review. Behavioural red and browser suites do not apply to Markdown.
- Evidence: Original ec185c5 and PR link 96ddac4. The [earlier verdict](https://github.com/jwilliams99/corto-challenge/pull/288#issuecomment-7931212173) covers 96ddac4 only. Revised head evidence pending on #288.

### Validation boundary

Verify both plans agree, each step has evidence fields and no implementation entered the diff. CI, independent review and fresh owner merge approval remain required for the revision.

### Merge boundary

Merge #288 only through the common gates. Record the approved canonical scope before launching queue work.

## Phase 1 — queue controls

### Status

🟡 In Progress

### Implementation steps

- Step: P1.1 · queue · phase-1-queue
- Status: ⏳ In Progress
- Implementation action: Replace #251 (f2b84ee) from current main. Address #257, #258, #259, #286 and #287. Preserve the architecture PDF, #253 panel removal and Open Highway guest journey. Extend the Listening page to start a party outside a room or queue only the selected valid recent play inside one. Keep title styling, artist underneath and action right. Validate bounded Spotify IDs (maximum 64) and URI consistency without inventing URIs. Require current revision and room lock for host removal in api/src/repositories/queue-repository.ts. Emit removal telemetry server-side only.
- Verification action: Exercise API and repository races, stale upserts, duplicate no-ops, malformed and missing tracks, guest and outsider denial, cross-room attempts and forged browser events. Assert one removal event on success and none on rejection. Test guest requests, both selection paths, busy states, wrapping and alignment on desktop and mobile. Inspect both model requests for private history.
- Evidence: Pending replacement PR, red and green commits, checks and review. #251 remains open with historical findings.

### Validation boundary

Verify issue criteria on the replacement head, unchanged PDF, selected-track privacy, queue state, browser journeys and common gates. Escalate any model leakage before proceeding.

### Merge boundary

Merge only the compliant replacement. Reconcile issue evidence after merge. Preserve #251 and its branch until separately authorised.

## Phase 2 — #268 provenance

### Status

🔵 Not Started

### Implementation steps

- Step: P2.1 · privacy · phase-2-privacy
- Status: ⛔ Blocked pending queue merge and phase approval
- Implementation action: Enforce permitted provenance at both api/src/dj/conversational.ts and api/src/dj/openrouter.ts before expanding memory. Supersede Decision B for inference. Align provider filters and guidance.
- Verification action: Inspect serialised requests with sharing on and off, including #226–228, queue, room metadata, derived profiles, accounts and follow-ups. Use forbidden canaries and positive controls for authored text and permitted evidence. Test withdrawal.
- Evidence: Pending #268 PR, red and green commits, suites and review.

### Validation boundary

Both model paths exclude prohibited data while preserving allowed evidence. Require common gates.

### Merge boundary

Merge dedicated privacy PR and reconcile #268 against actual evidence.

## Phase 3 — #265 conversational memory

### Status

🔵 Not Started

### Implementation steps

- Step: P3.1 · memory · phase-3-memory
- Status: ⛔ Blocked pending privacy merge and phase approval
- Implementation action: Compare #281 (8f58e58) and its findings with merged #278. Extend api/src/repositories/chat-message-repository.ts and api/src/server.ts with bounded backwards paging in both stores. Apply directRequest before counting. Select the latest 20 eligible prior human turns in chronological order and include the trigger once. Preserve HTTP and WebSocket replay.
- Verification action: Test over 100 messages, 20 intervening commands, ties, deletion, expiry, membership, room isolation, DJ replies, follow-ups and serialised privacy in both stores.
- Evidence: Pending replacement PR, red and green commits, suites and review. Preserve #281 as evidence.

### Validation boundary

Verify deterministic eligible history and exactly-once triggering without replay drift. Require common gates.

### Merge boundary

Merge dedicated memory PR and reconcile #265. No automatic disposition of #281.

## Phase 4 — #267 persistent suggestions

### Status

🔵 Not Started

### Implementation steps

- Step: P4.1 · suggestions · phase-4-suggestions
- Status: ⛔ Blocked pending memory merge and phase approval
- Implementation action: Extend the schema after 0010_chat_messages via an ordered reversible Knex migration for nullable validated suggestion payload and lifecycle. Preserve legacy text. Resolve by stored room and message identity with host and revision checks. Commit acceptance and queue mutation atomically. Broadcast only after commit in chat.ts. Replace partial-card submission in ui/app/chat.ts with authoritative acceptance.
- Verification action: Test clean installation, existing rows, down and reapply, deletion and purge, invalid payloads, failed writes, reconnect and replay. Exercise HTTP/WebSocket permissions, wrong room, guest, outsider, stale and concurrent acceptance. Verify one queue entry and no failed-write broadcast.
- Evidence: Pending #267 PR, migration evidence, red and green commits, suites and review.

### Validation boundary

Verify both stores, durable lifecycle, rollback effects and legacy compatibility in isolated databases including clean CI migration. Require common gates.

### Merge boundary

Merge dedicated suggestions PR after migration review and reconcile #267. No live migration authorised.

## Phase 5 — #269 authoritative transitions

### Status

🔵 Not Started

### Implementation steps

- Step: P5.1 · transitions · phase-5-transitions
- Status: ⛔ Blocked pending suggestions merge and phase approval
- Implementation action: Reassess remaining #269 after queue and acceptance work. Replace separate API writes with one revision-checked transaction. Separate preset or owned DJ selection from queue and playback. Reconcile optimistic audio in ui/app/page.tsx with authoritative state.
- Verification action: Exercise transaction rollback, attribution, conflicting revisions, transport errors, stale responses, guest and foreign DJ denial, malformed input and room isolation. Verify selection alone never advances playback.
- Evidence: Pending #269 PR, red and green commits, suites and review.

### Validation boundary

No partial transitions or stale playback. Recheck acceptance races and common gates.

### Merge boundary

Merge dedicated transitions PR. Record evidence and keep any residual #269 scope open.

## Phase 6 — #276 playback continuity

### Status

🔵 Not Started

### Implementation steps

- Step: P6.1 · continuity · phase-6-continuity
- Status: ⛔ Blocked pending transitions merge and phase approval
- Implementation action: Compare #280 (09818e9) and its findings. Extend api/src/providers/index.ts, queue checks, ui/app/spotify-player.ts and page controls. During user-controlled playback prepare one distinguishable playable fallback for an empty queue using permitted host and DJ choices. Isolate rotation by host and DJ. Exclude muted and current tracks. Later human requests take priority. Advance once on natural completion. Extend tests/e2e/party.mjs with isolated PostgreSQL, production server wiring and mocked external services.
- Verification action: Test SDK and preview endings, pause, stop, exit, late /current responses, stale revisions, simultaneous tabs, competing requests, guest denial, provider failures and privacy. Assert stable queue rows separately from status text. Verify real persistence and reconnect through the fixture.
- Evidence: Pending replacement PR, red and green commits, fixture evidence, suites and review. Preserve #280 as evidence.

### Validation boundary

Verify queue priority, no unwanted restart and authentic server behaviour with mocked providers. Require common gates. Live provider review remains separate.

### Merge boundary

Merge dedicated continuity PR including test fixture and reconcile #276. No automatic disposition of #280.

## Phase 7 — integrated acceptance

### Status

🔵 Not Started

### Implementation steps

- Step: P7.1 · acceptance · read-only detached main
- Status: ⛔ Blocked pending continuity merge and phase approval
- Implementation action: Exercise the integrated build at exact merged main with separate authenticated host and invited guest browsers, isolated PostgreSQL and mocked providers. Record demonstration limitations.
- Verification action: Run common suites and verify chat, suggestion, acceptance, reconnect, playback, follow-up, competing mutations and recovery. Distinguish any separately authorised live test from mocks. Review streaming and assistant restrictions and account eligibility before live use.
- Evidence: Pending main SHA, commands, results, security and CI gaps, provider limitations and handover.

### Validation boundary

Require traceable integrated evidence and all applicable gates. Do not declare demonstration readiness with unresolved restrictions, failures or unavailable checks.

### Merge boundary

Read-only acceptance has no implementation branch or merge. Require separate approved phases and reviewed PRs for stabilisation or close-out changes. No deployment.

## Deferred room work

Preserve #284 (4913527), #237 and #238 outside this sequence. Retain the approved room design, Profile & DJs management, navigation, accessibility, chat merge, draft and typing behaviour, WebP serving and queue integration criteria. Reconcile DJ selection with phase 5 before rescheduling. The new opener mock awaits separate approval.

## Deviations

### 2026-12-22 11:03 Australia/Sydney

- Recorded by Codex, requested and approved by Jason Williams at 2026-12-22 11:03 Australia/Sydney.
- Deviation and reason — the owner requested a clearer relationship between track and artist in the recent plays list.
- Impact — MU3 presentation and browser acceptance only. Permissions and data flows stay unchanged.
- Remedy — keep title styling, stack the artist underneath, align the action on the right and verify long text on mobile and desktop.
- Requires re-approval — yes. Re-approved by Jason Williams through this explicit UI request on 2026-12-22 11:03 Australia/Sydney.

### 2026-12-22 12:29 Australia/Sydney

- Recorded by: Codex plan coordinator
- Deviation: Replace memory-first delivery with queue, privacy, memory, suggestions, transitions, continuity and acceptance. Defer room redesign. Use approved local child configuration for parallel read-only audits then serial units. Restore canonical phase tracking.
- Reason: Unblock #251 first and cover all outstanding DJ priorities without losing historical evidence.
- Impact: Recovery phases 0–7 and DJ #263 sequencing. Jason Williams confirmed a compliant replacement satisfies the #251 request while preserving the original PR and branch.
- Remedy: Revalidate each phase against merged main. Obtain fresh plan review and approval. No retrospective approvals.
- Requires re-approval: yes
- Re-approved by: Jason Williams for sequence, configuration, audits and plan correction only
- Re-approved date: 2026-12-22 12:29 Australia/Sydney

### 2026-12-22 12:30 Australia/Sydney

- Recorded by: Codex plan coordinator
- Deviation: Lift the migration exclusion solely for #267.
- Reason: Existing chat storage lacks durable suggestion payload and status.
- Impact: Phase 4 schema, acceptance, replay and retention.
- Remedy: Reversible Knex migration with clean install, legacy data, rollback and purge tests.
- Requires re-approval: yes
- Re-approved by: Jason Williams for migration scope
- Re-approved date: 2026-12-22 12:30 Australia/Sydney

### 2026-12-22 12:31 Australia/Sydney

- Recorded by: Codex plan coordinator
- Deviation: Include a test-only production-wired PostgreSQL browser fixture in phase 6.
- Reason: The memory fixture duplicates the DJ pipeline and cannot establish integrated persistence.
- Impact: Phase 6 validation and phase 7 acceptance.
- Remedy: Isolate PostgreSQL and mock external services before detached acceptance.
- Requires re-approval: yes
- Re-approved by: Jason Williams for fixture scope
- Re-approved date: 2026-12-22 12:31 Australia/Sydney

### 2026-12-22 02:24Z (environment timestamp)

- Recorded by: Oz implementation agent for Phase 1, on the orchestrator's instruction
- Deviation: PR #288 was merged at fb62a77 with an owner approval comment at 02:18:19Z but without a recorded independent reviewer verdict at its final head 81d30c4. A retroactive independent review is commissioned and remains open. Deviation: the CI and deploy workflows are disabled by owner direction, so no CI evidence exists. Local npm run check and npm run test:e2e are the verification evidence until CI is restored. Issue #291 remains open.
- Reason: the workflow state and the #288 merge are recorded in the Phase 1 gate record above.
- Requires re-approval: yes
- Re-approved by: not recorded; owner confirmation requested in the pull request
- Re-approved date: not recorded
