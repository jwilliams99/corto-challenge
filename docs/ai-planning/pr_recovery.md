Created: 2026-12-22 11:00 Australia/Sydney\
Completed: Not completed\
Approved by: Jason Williams\
Approved date: 2026-12-22 11:02 Australia/Sydney\
Mirrors: None

# PR recovery

Jason Williams authorised replacement PRs from latest main on 22 December 2026. Keep published branches and review evidence intact. Do not backdate missing gates, rewrite history, restore prior approvals or change rules. CI work is on hold by owner direction. Report unavailable gates as blockers. No deployment, merge, original PR closure or branch deletion is authorised here.

## Pre-implementation gates

- Reuse the existing API, shared schemas, Knex repositories, Next.js page and browser journey named below. Cross-surface review covered API, UI, shared contracts and tests. No independent worker or MCP change. Extend existing services without introducing another persistence layer, DJ parser, player or permission model.
- Assets include Spotify credentials and listening history, room membership, conversation, host controls and queue state. Browser input crosses the API boundary. Only the API talks to persistence and inference. Spotify resolution stays outside inference. New surfaces include context selection, automatic playback transitions, queue deletion and DJ selection.
- Apply least privilege, input validation, data minimisation and isolated negative tests under SECURITY_BY_DEFAULT. Keep registration, session checks, membership, owner isolation, authenticated token storage, retention and parameterised writes. Validate requests centrally, reject stale revisions atomically and never log credentials. Exclude private listening history and Spotify-derived material from inference. No schema migration, broader provider permissions, infrastructure, CI or deployment changes.
- Use one branch and draft PR per phase in order from updated main after the preceding merge. Common files include shared/src/index.ts, api/src/api.ts, ui/app/page.tsx and tests/e2e/party.mjs. Stop on conflicts. Record original plan deviations with actual approval details before affected implementation. Preserve unrelated work.
- For each implementation, demonstrate failing regressions first in a marked [tdd-red] commit and correct them in the same session. Use factual commit bullets and ticket trailers. Inspect the entire diff, run npm ci, npm run check, authenticated host and guest npm run test:e2e, applicable security, hygiene and coverage checks. Investigate failures before retrying. Use isolated PostgreSQL state.
- Each PR needs a separate different-model review posted against its current head, including red evidence and independent suites. The author fixes critical and high findings before renewed review. Register minor findings with source and evidence. Verify issue acceptance after merge. Require a fresh owner approval comment at the latest head. Record PR links, observed results and actual merge commits before marking complete.

## Phase 0 🟡 In Progress

### MU0 🔎 Under Review — plan only

[PR #288](https://github.com/jwilliams99/corto-challenge/pull/288) on plan/pr-recovery/phase-0-MU0-plan. Publish this scope in docs/ai-planning/pr_recovery.md. Verify the diff is documentation only, run npm run check and independently review the boundaries and approvals. No behavioural red or browser test applies to this phase.

## Phase 1 🔵 Not Started

### MU1 ⛔ Blocked pending the preceding merge — conversation memory

Branch plan/pr-recovery/phase-1-MU1-memory. Replace #281 (8f58e58) for #265. #278 already landed. Extend api/src/repositories/chat-message-repository.ts and api/src/server.ts to page backwards in bounded queries across both stores. Reuse directRequest in api/src/dj/conversational.ts before counting the shared limit. Preserve replay semantics. Send the latest 20 eligible prior human turns chronologically and the trigger exactly once.

Validate more than 100 messages, 20 intervening commands, ties, deletions, expiry, room isolation, membership, DJ messages, follow-ups and serialised payload privacy in both stores.

## Phase 2 🔵 Not Started

### MU2 ⛔ Blocked pending the preceding merge — continuity

Branch plan/pr-recovery/phase-2-MU2-continuity. Replace #280 (09818e9) for #276. Extend api/src/providers/index.ts, API queue revisions and mute checks, ui/app/spotify-player.ts and page transport controls. Prepare one playable fallback during playback when the queue is empty. Use permitted host and DJ style choices and presets. Isolate rotation by host and DJ. Preserve requests, exclude muted and current tracks and advance once on natural completion.

Verify SDK and preview completion, pause, stop, exit, late responses, competing requests, stale state, guest denial, provider failure and privacy. Assert stable queue rows independently of changing status text.

## Phase 3 🔵 Not Started

### MU3 ⛔ Blocked pending the preceding merge — queue controls

Branch plan/pr-recovery/phase-3-MU3-queue. Replace #251 (f2b84ee) for #257, #258 and #259. Preserve the PDF and guest journey. Keep the playlist panel hidden as in #253. On the Listening page, let a user select a valid Spotify recent play to start a party when outside a room or queue that track in an active room. Share only the selection, never the history. Keep the title styling and place the artist directly underneath, with the action on the right. Test wrapping and alignment on desktop and mobile. Verify both paths and reject malformed provider identifiers without inventing URIs. Reuse ui/app/page.tsx request handling, shared track validation, API host checks, api/src/repositories/queue-repository.ts and playback telemetry. Require a bounded track ID and current revision on removal. Lock the room and reject stale mutations. Only the server may record a removal event.

Verify host success, rejected guests and outsiders, malformed identifiers, absent tracks, competing revisions, spoofed events, cross-room isolation, exactly one event on success and none on rejection. Preserve guest requests. Exercise busy states and selected-track privacy.

## Phase 4 🔵 Not Started

### MU4 ⛔ Blocked pending the preceding merge — listening room

Branch plan/pr-recovery/phase-4-MU4-room. Replace #284 (4913527) after continuity and queue changes land. Cover #237 and #238 and only the DJ-selection portion of #269. Retain the approved room design. Keep DJ management in Profile & DJs. Extend ui/app/page.tsx and ui/app/chat-pane.tsx with existing chat merging, track resolution and queue controls. Validate preset or owner DJ selection in api/src/api.ts against the current revision without starting playback or changing the queue.

Verify desktop and mobile navigation, keyboard access, host additions behind a DJ pick, overlapping chat submissions, failed sends, drafts, typing timeout, WebP serving and natural completion. Reject guest, foreign, malformed and stale DJ changes. Keep #269 open for remaining playback requirements.

## Deviations

### 2026-12-22 11:03 Australia/Sydney

- Recorded by Codex, requested and approved by Jason Williams at 2026-12-22 11:03 Australia/Sydney.
- Deviation and reason — the owner requested a clearer relationship between track and artist in the recent plays list.
- Impact — MU3 presentation and browser acceptance only. Permissions and data flows stay unchanged.
- Remedy — keep title styling, stack the artist underneath, align the action on the right and verify long text on mobile and desktop.
- Requires re-approval — yes. Re-approved by Jason Williams through this explicit UI request on 2026-12-22 11:03 Australia/Sydney.
