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

Use these catalogue records as a deterministic example, never as proof of a live model run.

| Input                           | Value                                                  |
| ------------------------------- | ------------------------------------------------------ |
| Shared ListenBrainz item `lb-1` | Red Lights by The Afterhours                           |
| Current sample track            | Red Lights, 122 BPM, indie dance                       |
| Frankie preset with no requests | Fair rotation selects Sun Room by Mira Lane at 115 BPM |
| Another eligible track          | Two Past Midnight by The Afterhours, 128 BPM, house    |

A useful discovery is that the same credited artist connects indie dance and house. The DJ can
suggest Two Past Midnight and explain the six BPM increase. The listener can inspect both track
credits. The catalogue supplies the styles and tempos. ListenBrainz supplies the shared artist and
title. Neither source establishes that the listener prefers house.

A test in [api.test.ts](../../api/src/api.test.ts) currently accepts a mocked answer claiming that
Sun Room shares an artist with `lb-1`. The evidence ID exists, but the artists differ. Turn that case
into a failing test before changing the implementation. Keep a separate valid positive example.
The goal is to reject the false relationship even when every ID is valid.

## Repository baseline and ownership

Reviewed `main` at `986a030` on 19 December 2026. Recheck the actual merge base, current PRs, issue
register and coordination discussions before picking up work. Phase summaries can lag the code.

| Area                                                                                    | Observed behaviour and consequence                                                                                                                                                                                  |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Provider adapters](../../api/src/providers/index.ts)                                   | `listenbrainzRecent` requests up to 20 items, deduplicates artist/title and assigns positional IDs such as `lb-1`. These IDs can change meaning on refresh. They cannot identify events across requests.            |
| [Listening storage](../../api/src/repositories/listening-item-repository.ts)            | `listening_items` upserts by account, provider and item key. Import time is not play time. Counting these rows cannot recover repeat plays.                                                                         |
| [Profile](../../api/src/repositories/profile-repository.ts)                             | `GET /api/profile` synthesises top genres from `track_plays`. The default discovery posture and nullable tempo/energy fields are not observations. Extend the existing view, keeping its contract intact.           |
| [API](../../api/src/api.ts)                                                             | ListenBrainz connection and sharing state live in a process-local map. History deletion and disconnect are different actions. See #41. A recorded catalogue selection belongs to the host account, not every guest. |
| [DJ selector](../../api/src/dj/openrouter.ts) and [rotation](../../api/src/dj/index.ts) | `recommendNext` accepts candidate IDs or real-song proposals and checks citation membership. Free text can still be wrong. Preserve `fairRotation`, mutes, host authority and revision checks.                      |
| [Phase 4](encore_phase_4_profile_and_djs.md)                                            | PR #112 merged real-song proposals. PR #118 covers resolution/playback, reviewed here as in-flight work. Check #121 before relying on a search match. Phase 4 owns playback, announcements and profile management.  |
| [Phase 5](encore_phase_5_conversational_dj.md)                                          | Already plans WebSocket transport, addressing, cover discovery and action cards. Reuse its protocols. Agree a single owner for the connection verifier before either phase changes it.                              |
| [Phase 6](encore_phase_6_aws_terraform.md)                                              | PR #119 concerns infrastructure. Keep this work independent of deployment. See #70 before enlarging `api.ts`, `page.tsx` or `api.test.ts`.                                                                          |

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

All units start at 📝 Pending Approval. Each unit below is a step with an implementation action,
verification action, acceptance criteria and an evidence field. Start from the merged predecessor per
[repository conventions](../../AGENTS.md). Reconcile any earlier start with the parent plan and record
the decision. One phase PR by default. Coordinate ownership of shared files before parallel work.

### MU1 · Verify claims against the selected track

**Step:** P8.1 · **Status:** 📝 Pending Approval. **Depends on:** approval and current Phase 4 contract review.

**Implementation action.** Add strict fact and proposal types, a pure verifier and a server-side reason renderer.
Wire them into `recommendNext` and the existing recommendation route. Separate catalogue selections
from title/artist proposals. If both an ID and title are supplied, require a consistent eligible match.
Do not use a generated slug or the first Spotify search hit as identity proof. Unknown real-song
metadata cannot support a factual claim. Drop unsupported proposals and fall back safely.

**Verification action and acceptance criteria.** In `api/src/dj/dj.test.ts` and API tests, cover the worked example in both
directions, duplicate and foreign IDs, reversed BPM deltas, refreshed `lb-1`, invented tracks,
inconsistent ID/title pairs, muted tracks, stale revisions and consent withdrawal during inference.
Every displayed fact must be independently reproducible. A false claim must never reach the UI.

**Evidence:** pending red/green commits, focused test output and a redacted before/after example.

### MU2 · Musical DNA for one listener

**Step:** P8.2 · **Status:** 📝 Pending Approval. **Depends on:** MU1.

**Implementation action.** Add the private insight route and a Musical DNA section in the Listening view.
Combine the current permitted ListenBrainz snapshot with labelled, account-scoped Encore observations.
Show distinct tracks, artists, genre distribution where supported, source and sample size. Let the LLM
choose one interesting pattern from verified facts. Expand “Why?” to show the contributing tracks.
Update on demand. Keep the first release ephemeral, with no new migration.

For the fixture where **both** Red Lights and Two Past Midnight appear in the listener’s permitted
sample, show “The Afterhours turn up in two styles in your sample, indie dance and house.”
If only Red Lights appears, describe Two Past Midnight as a discovery, never as a past listen.
For live items without catalogue matches, a repeated artist across distinct titles can still support
a pattern. For example, “Three of the eight tracks in this sample credit the same artist, each
with a different title.” Compute both counts in code and cite each matching track. Never attach demo metadata to a real recording based on a similar title.

**Verification action and acceptance criteria.** Test empty, single-track, repeated and mixed-provider samples. One distinct
track supports a descriptive fact only. Require at least two linked tracks for a pattern. Do not infer
personality, long-term taste, frequency or time trends from deduplicated data. Test loading, failure,
revocation, demo labelling and isolation with two accounts in Playwright.

**Evidence:** pending API tests, browser journey and a sanitised example with coverage.

### MU3 · Find another connection

**Step:** P8.3 · **Status:** 📝 Pending Approval. **Depends on:** MU1 and MU2. Coordinate with Phase 5 MU3.

**Implementation action.** Generate candidate links from verified credits and catalogue genres. Let the model
rank the supported links for novelty and relevance. Return one connection with both endpoints and
its evidence. “Find another” excludes prior links, including reversed pairs. Offer an explicit
“no more verified connections” state. For cover versions require a permitted, verified work/recording
relationship. Reuse or contribute the Phase 5 fixture for _Since U Been Gone_. Identical titles alone prove nothing.

**Verification action and acceptance criteria.** Test unrelated tracks with the same title, ambiguous artists, absent metadata,
a valid cross-genre link, exhausted results and injected metadata. Never assert influences, musical
techniques or collaborations based solely on model knowledge. Viewing a link cannot mutate the queue.

**Evidence:** pending fixture provenance, positive and negative tests, and a browser capture.

### MU4 · Measure what the model adds

**Step:** P8.4 · **Status:** 📝 Pending Approval. **Depends on:** MU1 for DJ evaluation, MU2–3 for insight cases.

**Implementation action.** Add synthetic JSON cases in `tests/fixtures/insights/`, a runner in
`scripts/evaluate-dj.mjs` and an `npm run eval:dj` script. These are proposed paths and commands.
Run offline by default, using injected responses and a fixed clock. Each case records a goal,
permitted evidence, eligible tracks, current track, preset, requests, mutes, acceptable outcomes,
forbidden claims, expected call count and expected failure mode. Freeze those labels before comparing
methods. Keep a few cases out of prompt development.

| Method                  | Decision rule on the same eligible input                                                                                                                                                                   |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fair rotation           | Use the existing function. Honour requests, then order by distance from preset BPM.                                                                                                                        |
| Simple preference score | Count matching artist credits and style labels in the permitted sample. Award one point per distinct matching item, even if both match. Break ties by fair rotation. Missing observations contribute zero. |
| Constrained model       | Give the model the same candidates and facts. Ask it to select a connection that meets the stated goal, then run the verifier. Score open-ended real-song suggestions separately.                          |

For private insights compare the model’s choice with the first eligible fact in a stable rules ordering.
Try two prompts on the same snapshot. First ask for the strongest pattern. Then ask for a less obvious
link that still explains a familiar track. Compare what changes, retain one example where the simple
rule wins, and record why the chosen prompt helps or fails. Do not manufacture a win.

**Verification action and acceptance criteria.** Include at least these cases, with both good and hostile model responses.

| Case                                                      | Oracle                                                                                                 |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Worked example, goal “same credit, different style”       | `midnight` supports the link. `sun` with `lb-1` fails even though its citation resolves.               |
| Change only the artist credit                             | The previous artist link disappears. A stale generated claim fails.                                    |
| Empty, one item, duplicates or missing genres             | Correct sample size and qualified wording. Skip private insight inference without an eligible pattern. |
| Revoked grant, another account, forbidden provider        | Zero calls for a wholly disallowed request. Zero forbidden markers in mixed prompts or outputs.        |
| Injected title, unknown fact, malformed JSON, timeout     | No unauthorised action. Explicit fallback or abstention, within the call budget.                       |
| Muted pick, repeated current track, room revision changes | No stale or ineligible result. No duplicate queue update.                                              |

Fail offline verification on **any** unsupported displayed claim, authorisation failure, unexpected
call, wrong fixture outcome or silent fallback. Report valid citations and factually correct claims
as separate counts, both before and after validation. Score eligible first choices against the
acceptable set over all answerable cases. Count fallback, abstention and repeated picks separately.
Use “not applicable” for empty denominators. Mocked responses test the pipeline only.

A separately approved `npm run eval:dj -- --live` run may use synthetic cases with a named model,
fixed prompt version, explicit spend and call caps and no secrets in reports. Record revision, fixture
version, settings, trial count, model calls, latency (median, p95 and maximum), tokens and cost where
available. Blind the method labels and have a reviewer mark each answer for relevance, surprise and
usefulness, each 0–2 (absent, partial, strong). Publish paired wins, ties, losses and limitations.
Recommend the model for a goal only if it beats the stronger baseline on more paired cases than it
loses, with no safety failures. Otherwise retain the simpler rule for that goal.

Do not infer preference from the existing `POST /api/party/telemetry` alone. It accepts a supplied
room ID and lacks a unique exposure link. Before reporting acceptance or skip rates, validate room
membership, bind a server-issued recommendation ID to its exposure and deduplicate outcomes.

**Evidence:** pending offline command output, scorecard and redacted failed case. Explicitly mark
live results unmeasured until run.

### MU5 · Preserve listening events for time-based questions

**Step:** P8.5 · **Status:** 📝 Pending Approval. **Depends on:** MU2 and an approved retention and consent design.

**Implementation action.** Resolve #41 or adopt its merged solution first. Persist grants by subject, purpose,
source and version. Keep the current distinct-item view. Add a separate event repository with
in-memory and Knex implementations and the next reversible migration after the latest merged one
(`0005` at review). Save provider play time in UTC and stable event identity, scoped by account and
provider. Use an atomic unique constraint for overlapping pages and advance the cursor only after a
successful write. Preserve legitimate repeats. Where identity or coverage is uncertain, mark the
window incomplete. Never rebuild dates from `lb-N`, import time or host selections.

**Verification action and acceptance criteria.** In an isolated schema, run migration up/down/up, duplicate imports, concurrent
refreshes, distinct plays of the same song, equal timestamps, missing timestamps and late arrivals.
Use half-open windows in the listener’s selected timezone, including daylight-saving transitions.
Show exact coverage. Compare only complete equivalent windows. Test expiry, revocation, disconnect
and deletion separately, including derived facts and caches.

**Evidence:** pending migration and rollback logs, parity tests, retention decision and deletion test.

### MU6 · Ask a private question

**Step:** P8.6 · **Status:** 📝 Pending Approval. **Depends on:** MU2–3 and Phase 5 interaction design. Trends need MU5.

**Implementation action.** Start with “Which artist links two styles in this sample?” and “What connects these
tracks?”. Use a private authenticated request and response. Keep both question and answer out of
party chat, broadcasts, shared transcripts and logs. Let the model select an allowlisted intent and
fact IDs in one bounded response. Resolve the scope server-side and render the answer from verified
facts. For “What changed this week?” add a read-only window comparison only after MU5. If the
history is incomplete, explain which dates are missing and offer a sample-based question instead.

**Verification action and acceptance criteria.** Assert citations resolve for the caller. Exercise unsupported questions,
oversized input, malicious instructions, another user’s IDs, missing windows and rate limits.
Observe a second browser’s WebSocket traffic and assert it receives neither question nor answer.

**Evidence:** pending intent fixtures, denial tests and two-browser trace using synthetic data.

### MU7 · Read the room

**Step:** P8.7 · **Status:** 📝 Pending Approval. **Depends on:** MU1, MU3, Phase 5 room controls and durable room grants.

**Implementation action.** Use Phase 5 addressing rules and action cards. With the owner alone, the DJ can
respond automatically. With guests present, require an explicit mention of the active DJ. Let each
participant opt in to sharing specific items for this room and preview what other people will see.
Build only from that selection. Require at least two distinct consenting contributors for a group
claim. Rank candidates by the number of contributors with a verified connection, giving each person
at most one vote per candidate. Prefer the least recently represented contributor on a tie.
Let the model choose among remaining ties using the room’s stated goal and explain the shared link
using approved facts. Use fair rotation if that choice fails validation. If no overlap exists, offer fair rotation and say why.

Show a card with the connection, shareable evidence and a dismiss option. Never identify a private
preference or name a contributor without that grant. Only explicit host confirmation may change the
queue. Recheck the room, grants, mutes and revision on confirmation. Expire superseded cards.

**Verification action and acceptance criteria.** Test an owner, consenting guest and silent guest in distinct sessions. Adding
a non-participant’s private history must leave the decision unchanged. Test a prolific guest, ties,
no overlap, guest departure during inference, withdrawn sharing, two simultaneous confirmations and
cross-room replay. Require zero private data leakage and at most one authorised queue mutation.

**Evidence:** pending fairness fixtures, membership tests and a three-session recorded journey.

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
