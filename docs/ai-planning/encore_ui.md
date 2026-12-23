Created: 2026-12-22 13:28 Australia/Sydney\
Completed: Not completed\
Approved by: Jason Williams\
Approved date: 2026-12-22 13:34 Australia/Sydney\
Mirrors: None

# Encore UI

Jason Williams approved the desktop and mobile DJ opener designs on 2026-12-22 13:27 Australia/Sydney and requested the same visual treatment across Encore. Jason Williams subsequently requested earlier visual delivery. He approved UI0 and UI1 before queue work on 2026-12-22 13:34 Australia/Sydney. The local-only sequencing exception below followed at 2026-12-22 13:35 Australia/Sydney. Plan and phase approval, implementation, PR disposition, merge and deployment remain separate decisions.

## Relationship to recovery

Baseline `fb62a77` (#288). Insert UI0 (documentation) then UI1 (one presentation PR for every current screen) before [PR recovery](pr_recovery.md) P1.1. Preserve the six recovery units in order — queue → provenance → conversational memory → persistent suggestions → authoritative transitions → playback continuity — followed by P7.1 integrated acceptance. [DJ remediation](dj-p0.md) delegates to that plan. Keep the original [#284](https://github.com/jwilliams99/corto-challenge/pull/284) open on its #280 stack at `491352707bcc10a3e0cf31892d05819c94d03d53` as comparative evidence. It tackles the listening room and relocating DJ controls, with additional API, chat and static serving work. It does not cover the full visual rollout. Preserve the branch, comments, #237 and #238. Do not merge the stack, rewrite it or infer issue closure from trailers.

The #284 description reports red evidence at d190271 (focus), 971a241 (host add), d28c7a2 (WebP), c2a5ce5 (draft), b684c31 (management) and 98e56d1 (API before ffb746f). It reports 351 tests and browser checks on 4913527 with fixtures, with an earlier status-text comparison recorded on #276. These are historical author claims. Reproduce against the integrated baseline and compare queue rows separately from transient announcements.

### Queue coordination

The locked worktree on `plan/pr-recovery/phase-1-queue` was clean at fb62a77 on inspection. The [pause request](https://github.com/jwilliams99/corto-challenge/discussions/290#discussioncomment-20611496) records the handover. Recheck current state and confirm coordination before starting UI1. Preserve the tree, lock, branch and any new work. Do not develop competing edits to ui/app/page.tsx, ui/app/style.css or tests/e2e/party.mjs. After UI1 merges, hand off the exact SHA, selectors, screenshots and checks. The queue owner refreshes from merged main, reconciles overlaps and reruns all gates on the updated head before push or review.

## Pre-implementation gates

### Prior art and reuse

UI0 reuses the planning structure and evidence in pr_recovery.md and dj-p0.md at fb62a77. Cross-surface changes are unnecessary for documentation. The public boundary is the plan and two static, synthetic preview captures. Exclude personal data, local paths, executable previews and credentials. The private handoff was unavailable (see #63).

Extend ui/app/style.css variables and existing responsive rules, ui/app/layout.tsx local Bricolage Grotesque and Figtree fonts, ui/app/page.tsx navigation, role-aware rendering, forms and Future stubs. Reuse chat-pane.tsx, chat.ts, announcements.ts, logic.ts, transport.ts and spotify-player.ts for existing semantics and state. Keep the current React tree stable across breakpoints. No new UI library, font service, router, protocol, client state store or duplicate domain logic. Reuse existing tests and tests/e2e/party.mjs.

Cross-surface check against the future integrated head **pending**. Before each implementation phase, read the private handoff, AGENTS.md, both READMEs, current plans and rules. Compare UI, api/src/api.ts, provider and DJ boundaries, shared/src/index.ts, tests, docs, worker and MCP equivalents, #284 findings, issue criteria and all in-flight branches. Record exact main SHA, overlap, reuse decisions and refreshed threats. Pause for unmet dependencies or material changes. No new service, migration, workflow or external dependency proposed.

### Threat model

Apply SECURITY_BY_DEFAULT controls for least privilege, input handling, confidentiality and safe defaults.

- Browser → API and socket. Protect sessions, invites, membership and room revisions. Require Spotify registration including samples. Derive controls from existing authority. Verify guest, expired, cross-room, stale and duplicate actions remain denied by the server. Never substitute a preview role switch.
- API → DOM. Treat track names, messages, artwork and DJ text as untrusted. Use escaped React text, existing approved URLs and local assets. No copied preview scripts, raw HTML or new network destinations. Keep account data, credentials, invite links and private messages out of public captures and logs. Use synthetic fixtures.
- Account → party and inference. Keep private listening separate, Spotify display only and permitted evidence explicitly consented. No change to prompts, model inputs, provider permissions or data retention. Verify revocation, account switches and navigation cannot expose stale private data.
- No new trust boundary. Preserve user-controlled playback and real capabilities. API, storage, security, infrastructure, commerce and automation changes are excluded. Revert the affected presentation PR through review if access, consent, playback or layout regressions emerge.

### Visual acceptance

Use the approved [desktop](../design/dj-opening-desktop.png) and [mobile](../design/dj-opening-mobile.png) DJ opener references. The sample role switch, countdown, queue suggestions and history illustrate layout only. Preserve a dark canvas (#101012), charcoal panels (#1c1c20), fine borders (#39383f), warm white text (#faf9f7), muted secondary text (#c3bfc9), orange actions (#ff8059) with dark labels, clear lime focus, rounded 20px panels and pill controls. Use Bricolage for display and Figtree for reading. Reserve the warm artwork gradient for the main feature. Use quieter panels for forms, history and chat. Keep text labels alongside colour cues.

Check 1440, 1024, 841, 840, 390 and 320 CSS pixel widths, keyboard-only use, 200% zoom, touch, reduced motion, visible focus and WCAG AA contrast. Verify long names, empty, loading, unavailable, success, validation, failure and reconnect states where applicable. No page-level horizontal clipping, inaccessible destinations, hidden errors, duplicate focus stops or covered composer. Capture sanitised desktop and mobile evidence per screen and role, comparing room views with the approved references.

### Delivery and evidence

One orchestrator and one child per merge unit, serial after preceding merge except for the local UI1 start below. Each step below is one unit, one branch under `plan/encore-ui/` with the stated suffix and one draft PR quoting its ID. Claim relevant Discussion and issue work first. Record actual approver, date and scope before implementation. Update phase and step states immediately, attach PR links on opening, record blockers publicly and maintain handover. Log and re-approve material deviations before continuing.

Use clean worktrees from current main and npm ci. For behaviour and security changes commit a local [tdd-red] test first, observe intended failure and follow with green in the same session. Record both SHAs and commands. For visual changes capture the baseline and verify layout assertions and screenshots. Inspect full git diff origin/main...HEAD and conflict markers. Require npm run check before commit and every push and after rebase, plus npm run test:e2e for UI phases. Use isolated PostgreSQL and separate registered host and invited guest contexts. Diagnose and record failures before retrying. Keep local app runs Docker-only.

Require CI_GATES including formatting, lint, types, duplication, tests, coverage, secret scans, SAST, dependency and applicable supply-chain checks. Missing CI blocks merge. Commission independent different-model review immediately on opening and on every new head, with detached checkout, red demonstration, suites, diff, chronology and overlap checks. Record outages, verdict, minor issues and resolution of blockers. Require green gates, explicit posted reviewer approval and owner “Approved for merge” comment after latest push. Only an authorised non-author merges. Record merge SHA, acceptance evidence and issue disposition before completion. No deployment.

## Phase 0 — scope and reference record

### Status

🟡 In Progress

### Implementation steps

- Step: U0.1 · UI0 · phase-0-UI0-plan
- Status: 🔎 Under Review
- Implementation action: Publish the approved draft at docs/ai-planning/encore_ui.md with the companion amendments and a durable, sanitised design reference. Record the confirmed insertion before queue work and preserve the relative recovery order.
- Verification action: Compare both planning records, scope, approval chronology, #284 and issue evidence. Scan public documentation for private material.
- Evidence: Both phases approved above. Verified #284 remains open on #280 and #237 and #238 remain open. Static references linked above. [PR #292](https://github.com/jwilliams99/corto-challenge/pull/292) opened at 5ceea6b. Local npm ci and npm run check passed with isolated PostgreSQL, 369 tests and a successful build. Gitleaks and TruffleHog found no matches in the change. CI paused, #291 open. Pending independent review, all remote gates, owner merge approval and merge SHA.

### Validation boundary

Documentation only. Common gates apply. Behavioural red and browser runs are unnecessary for this phase.

### Merge boundary

Merge UI0 independently. Apply the 13:35 local-only exception in Deviations. A merge veto for missing CI still blocks merge. No UI1 publication until UI0 merges and UI1 is refreshed and reverified.

## Phase 1 — all current screens

### Status

🔵 Not Started

### Implementation steps

- Step: U1.1 · UI1 · phase-1-UI1-presentation
- Status: ⛔ Blocked pending posted independent plan review, queue coordination and refreshed pre-implementation gates
- Implementation action: Apply the shared visual rules to all current views and controls in one presentation PR. Limit edits to styles, presentational markup, accessibility and corresponding tests. Use existing data, handlers, navigation and authority. Preserve control availability, side effects and active component state.
- Verification action: Exercise the screen matrix below using registered host and invited guest contexts, compare all sixteen desktop and mobile reference views with corresponding supported states and document differences. Run the common gates.
- Evidence: Pending baseline, PR, test commits, captures, observed commands and results, CI, reviewer verdict, owner comment, merge SHA and queue handover.

#### Screen matrix

Use the local all-screen preview (encore-preview.html) and paired desktop and mobile captures for welcome, entry, room, guest, listening, profile, concerts and merch. Treat these as design proposals extending the approved DJ opener pair. Preserve only sanitised references in public evidence.

| Surface                  | Presentation and verification                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shell, welcome and entry | Style navigation, sign-in, invite return, registration errors, sample access, room creation, joining, seed and resolution states. Verify all five destinations, keyboard navigation, sign-out and failure recovery at narrow widths.                                                                                                                                                                                                                             |
| Host and guest room      | Show the real DJ and role, artwork, current player, Up next, existing request, sharing, recommendation, consensus and DJ controls immediately. Verify role-appropriate access, disabled states, long labels, no fake playback and no state reset on resize.                                                                                                                                                                                                      |
| Room chat and history    | Above 840px use a 1.55:1 desktop grid with player and queue left and full-height chat right. Keep chat header and composer visible while the feed scrolls independently. Where queue history exists, bound its height, keep its heading visible and scroll its keyboard-focusable list independently of chat and the page. At 840px and below stack player, queue, chat then available history. Test long feeds, focus, keyboard scrolling, reconnect and touch. |
| Listening                | Distinguish Spotify display, ListenBrainz consent and Musical DNA. Across every track row stack artist below title and align existing actions at right. Check wrapping, disconnected, connected and revoked states, private history isolation and no new action paths.                                                                                                                                                                                           |
| Profile & DJs            | Style fingerprint, presets, custom forms and every existing management affordance in place. Check validation, ownership and guest restrictions. No relocation of functionality in this PR.                                                                                                                                                                                                                                                                       |
| Concerts and Merch       | Keep both visible as coming_soon stubs. Check desktop and mobile navigation and return to room.                                                                                                                                                                                                                                                                                                                                                                  |

### Validation boundary

Apply common gates and visual checks. Compare queue rows apart from transient notices. Verify existing behaviour, including chat focus, selection and playback, remains intact. Record missing capabilities separately. Do not fabricate data to make a screenshot match.

P1.1 owns new selection and removal paths. P4.1 owns durable suggestions, P5.1 authoritative DJ selection and P6.1 continuity. Reconcile #284 management relocation, chat merge, draft rejection, typing timeout, WebP serving and missing history separately with approved scope and tests. Use available artwork and formats. No new endpoints, simulated controls, fabricated history, role switch, automatic countdown or preview scripts. Extend the same presentation as capabilities land in their own units.

### Merge boundary

Merge UI1 only after the full screen matrix and common gates pass. Record the exact integrated head, outstanding functional gaps, fixture limitations and queue handover. Resume queue work under pr_recovery.md after its own approval. No second presentation PR. Record closure and actual completion time after verified merge, then archive the plan via git mv in reviewed documentation close-out. Keep #284 and unresolved issues intact.

## Deviations

### 2026-12-22 13:35 Australia/Sydney

- Recorded by: Codex UI0 coordinator
- Deviation: Allow isolated local UI1 work before UI0 merges, only after a different-model independent reviewer posts a verdict on the current UI0 head with no unresolved plan defects.
- Reason: CI is paused while the project stabilises locally.
- Impact: Only the local UI1 start changes. Queue work remains paused. Missing CI, #291 and outstanding approvals still block merge.
- Remedy: Coordinate with the queue owner and refresh pre-implementation gates on fresh main. Keep UI1 local. Before any UI1 push or PR, require UI0 merge, refresh from merged main and rerun all checks including browser tests. Retain every merge gate. No workflow dispatch or deployment.
- Requires re-approval: yes
- Re-approved by: Jason Williams
- Re-approved date: 2026-12-22 13:35 Australia/Sydney
