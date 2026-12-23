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

## Current sequence

Jason Williams approved the desktop and mobile DJ opener designs on 2026-12-22 13:27 Australia/Sydney. Following #288, [Encore UI](encore_ui.md) UI0 and UI1 precede P1.1. UI1 styles all current screens including existing room controls. Only presentation moves forward. Retain #284, #237 and #238 for functional reconciliation. Defer new controls, state and server behaviour to their approved owners. Resume P1.1 through P7.1 in the recorded order on updated main. See the deviations below for the local-only start exception.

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

## Phase 0 — recovery plan

### Status

🟡 In Progress

### Implementation steps

- Step: P0.1 · MU0 · phase-0-MU0-plan
- Status: ⛔ Blocked on outstanding gate evidence after merge
- Implementation action: Reconcile both plans, scope, approvals, dependencies, security and evidence in [PR #288](https://github.com/jwilliams99/corto-challenge/pull/288).
- Verification action: Inspect chronology and documentation-only diff, scan, run npm run check and obtain fresh review. Behavioural red and browser suites do not apply to Markdown.
- Evidence: Original ec185c5 and PR link 96ddac4. The [earlier verdict](https://github.com/jwilliams99/corto-challenge/pull/288#issuecomment-7931212173) covers 96ddac4 only. Head 81d30c4 merged as fb62a77 with an [owner comment](https://github.com/jwilliams99/corto-challenge/pull/288#issuecomment-7934176480). The [blocking review](https://github.com/jwilliams99/corto-challenge/pull/288#issuecomment-7933280332) covers ab93f3c. No fresh independent approval observed for the merged head. #291 remains open. Completion cannot be certified.

### Validation boundary

Verify both plans agree, each step has evidence fields and no implementation entered the diff. CI, independent review and fresh owner merge approval remain required for the revision.

### Merge boundary

The #288 merge did not establish satisfaction of the common gates. Record the approved canonical scope before launching queue work.

## Phase 1 — queue controls

### Status

🔵 Not Started

### Implementation steps

- Step: P1.1 · queue · phase-1-queue
- Status: ⛔ Blocked pending UI1 merge, refreshed queue baseline and phase approval
- Implementation action: Replace #251 (f2b84ee) from current main. Address #257, #258, #259, #286 and #287. Preserve the architecture PDF, #253 panel removal and Open Highway guest journey. Extend the Listening page to start a party outside a room or queue only the selected valid recent play inside one. Keep title styling, artist underneath and action right. Validate bounded Spotify IDs (maximum 64) and URI consistency without inventing URIs. Require current revision and room lock for host removal in api/src/repositories/queue-repository.ts. Emit removal telemetry server-side only.
- Verification action: Exercise API and repository races, stale upserts, duplicate no-ops, malformed and missing tracks, guest and outsider denial, cross-room attempts and forged browser events. Assert one removal event on success and none on rejection. Test guest requests, both selection paths, busy states, wrapping and alignment on desktop and mobile. Inspect both model requests for private history. Reuse the UI1 row treatment and verify all new controls in both layouts.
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
- Verification action: Run common suites and verify chat, suggestion, acceptance, reconnect, playback, follow-up, competing mutations and recovery. Distinguish any separately authorised live test from mocks. Review streaming and assistant restrictions and account eligibility before live use. Compare all screens against the UI1 references in this read-only pass.
- Evidence: Pending main SHA, commands, results, security and CI gaps, provider limitations and handover.

### Validation boundary

Require traceable integrated evidence and all applicable gates. Do not declare demonstration readiness with unresolved restrictions, failures or unavailable checks.

### Merge boundary

Read-only acceptance has no implementation branch or merge. Require separate approved phases and reviewed PRs for stabilisation or close-out changes. No deployment.

## Deferred room work

Preserve #284 (4913527), #237 and #238 outside this sequence. Retain the approved room design, Profile & DJs management, navigation, accessibility, chat merge, draft and typing behaviour, WebP serving and queue integration criteria. Reconcile DJ selection with phase 5 before rescheduling. See [Current sequence](#current-sequence) for the approved presentation scope.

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

### 2026-12-22 13:34 Australia/Sydney

- Recorded by: Codex UI0 coordinator
- Deviation: Insert UI0 documentation and UI1 presentation before P1.1.
- Reason: Deliver the approved visual direction across current screens earlier.
- Impact: Queue work waits for UI1. Existing recovery order, permissions and functional scope remain intact.
- Remedy: Refresh the queue baseline after UI1 merges and compare all screens again at P7.1.
- Requires re-approval: yes
- Re-approved by: Jason Williams
- Re-approved date: 2026-12-22 13:34 Australia/Sydney

### 2026-12-22 13:35 Australia/Sydney

- Recorded by: Codex UI0 coordinator
- Deviation: Allow isolated local UI1 work before UI0 merges, only after a different-model independent reviewer posts a verdict on the current UI0 head with no unresolved plan defects.
- Reason: CI is paused while the project stabilises locally.
- Impact: Only the local UI1 start changes. Queue work remains paused. Missing CI, #291 and outstanding approvals still block merge.
- Remedy: Coordinate with the queue owner and refresh pre-implementation gates on fresh main. Keep UI1 local. Before any UI1 push or PR, require UI0 merge, refresh from merged main and rerun all checks including browser tests. Retain every merge gate. No workflow dispatch or deployment.
- Requires re-approval: yes
- Re-approved by: Jason Williams
- Re-approved date: 2026-12-22 13:35 Australia/Sydney
