Created: 2026-12-22 12:29 Australia/Sydney\
Completed: Not completed\
Approved by: Jason Williams\
Approved date: 2026-12-22 12:29 Australia/Sydney\
Mirrors: None

# Conversational DJ remediation · #263

These dates refer to the recovery coordination baseline only. The [original DJ record](https://github.com/jwilliams99/corto-challenge/blob/1b84112/docs/ai-planning/dj-p0.md) recorded implementation approval by Jason Williams on 22 December 2026 (Australia/Sydney) from base 34b7645 without an exact approval time. No historical time is inferred. The [canonical recovery plan](pr_recovery.md) governs all remaining steps, statuses, branches, validation and merge boundaries. Revised recovery plan approval is recorded below; individual phase approvals and all other stated gates remain required before implementation.

## Revised recovery plan approval

Recording date: 2026-12-22 Australia/Sydney. This is the recording date, not an asserted approval date; the exact approval time is not independently available.

Jason Williams replied “approved” in chat to the explicit request to approve the revised recovery plan presented at PR #288 head `ab93f3c1906364fbbe80c6622647614a671f4583`. This is plan approval only: it does not authorise merging PR #288, deployment, CI changes, PR closure, branch deletion or waiving or bypassing any gate. Prior approvals and deviations retain their recorded scope.

## Pre-implementation gates

Reuse the [audited seams and delivery gates](pr_recovery.md#pre-implementation-gates). Recheck API, UI, contracts, repositories, tests and worker equivalents on merged main before each phase. No parallel DJ pipeline. Preserve authentication, membership, host authority, revision integrity, consent, retention and room and account isolation. Permit only the phase 4 migration. Require red-first evidence, isolated suites, browser journeys, remote gates and fresh independent and owner approvals.

## Policy and threat model

The [Developer Policy](https://developer.spotify.com/policy) III.13–14 and [Developer Terms](https://developer.spotify.com/terms) govern [catalogue search](https://developer.spotify.com/documentation/web-api/reference/search). Supersede Phase 5 Decision B. Keep Spotify content, derived profiles, account names and prior catalogue-enriched replies outside inference even with playlist sharing enabled. Allow authored requests and independently licensed, consented evidence only. Resolve after generation. Keep SDK playback user controlled. Separate review of streaming and assistant restrictions remains necessary before release.

## Issue evidence and dependencies

- #264 and #266 are closed. Preserve persisted-track projection and failed-send fallback from #270 (02166b5), recording and artist matching from #273 (b6910dc) and addressed requests from #278 (1c0e49a). These merged changes do not establish the remaining fixes.
- [Encore UI](encore_ui.md) UI1 precedes the #251 replacement and covers existing presentation only. Preserve P1.1 → P2.1 → P3.1 → P4.1 → P5.1 → P6.1 → P7.1. P4.1 supplies durable suggestions, P5.1 owns revision-checked DJ selection and P6.1 owns continuity. The approved visual direction does not authorise new opener generation, automatic two-pick queueing or permission changes.
- After the #251 replacement, P2.1 protects both model inputs (#268) before P3.1 expands eligible history (#265, compare #281). Verify consent canaries, chronological retrieval and trigger identity.
- P4.1 adds durable suggestions and atomic host acceptance (#267) before P5.1 reconciles remaining revision, personality and transport changes (#269). Verify migration, reconnect, concurrency and rollback.
- P6.1 covers #276 (compare #280) and the PostgreSQL browser fixture. P7.1 checks authenticated integrated journeys and provider restrictions. All remain blocked by the preceding recovery gates.

## Deviations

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
