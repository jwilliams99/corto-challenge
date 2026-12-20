# 🎵 Encore phase 5 conversational AI DJ and unexpected connections plan

> **Parked — superseded 2026-12-20 Australia/Sydney.** This preparation draft (never approved, never
> implemented) is superseded by the Phase 5 plan v2 at
> [`../encore_phase_5_conversational_dj.md`](../encore_phase_5_conversational_dj.md) on owner direction
> recorded in the v2 plan's requirements record and deviations. Retained unchanged for traceability;
> it is not an active plan and authorises no implementation.

Created: 2026-12-18 15:58 Australia/Sydney
Completed: Not completed
Approved by: Pending — explicit human approval required
Approved date: Pending
Mirrors: None

This document breaks Phase 5 of [`encore.md`](encore.md) into bounded merge units,
acceptance criteria and required validation. It is **preparation only** and does not
authorise implementation. Where this document and the parent plan differ, the parent plan
is authoritative until the deviation process reconciles them.

## 🔵 Phase status

🔵 Not Started

Phase 5 follows the merged completion of Phase 4 ([`encore_phase_4_profile_and_djs.md`](complete/encore_phase_4_profile_and_djs.md)).
It is prepared here for review and explicit human approval; no Phase 5 implementation may begin until this plan
is approved with its pre-implementation gates confirmed.

## 🎯 Outcome

A live party room playing real music end to end, with an interactive conversational AI DJ operating over a WebSocket
chat panel, party-wide chat, music adaptation and connection discovery:

- **Real-Track Playback (MU0 group)**: Rooms carry resolved real Spotify tracks; the synth engine and the fictional
  catalogue are removed completely; in-browser playback via the Web Playback SDK for Premium allowlisted users, with
  Audio Preview Clips and honest labelled states for everyone else.
- **WebSocket Party Chat Panel**: A room-scoped chat shared by the host, invited guests and the room's active DJ.
  Listeners can chat with the DJ and with each other.
- **DJ Addressing Rules**: The DJ replies only when directly addressed as `@<dj name>`, except when the chat room
  contains only the owner and the DJ — then every message is treated as addressed to the DJ. Once any invited guest
  has joined (more than two participants in the chat room), the DJ responds only to `@<dj name>` mentions.
- **Dynamic Music Adaptation**: The DJ adapts song choices and running orders based on conversational instructions and audience feedback.
- **Unexpected Connection Discovery**: The signature feature identifying surprising cross-genre or cover-song links
  between participants' histories (specifically demonstrating the _Since U Been Gone_ Kelly Clarkson vs A Day to Remember link).
- **Interactive UI Chat Drawer**: Slide-out in-room chat interface with message stream, `@<dj name>` mention support
  and one-click action cards ("Queue suggestion", "Accept running order").

## 📋 Requirements record

Recorded from Jason Williams in conversation on 19 December 2026 (Australia/Sydney):

- A WebSockets chat panel lets a user chat with their DJ.
- If the user invites people to a listening party, any invited user can use the same chat box to talk to the DJ and
  to the other listeners in the party.
- To talk directly to a DJ, a user writes `@<dj name>`; the DJ replies only when asked directly.
- If the chat room contains only the user and the DJ (no invited party), the DJ automatically assumes the user is
  talking to it.
- The DJ responds only to `@<dj name>` once there are more than two people in the chat room.

Interpretation recorded: the two readings of "more than two people" (counting humans only, or counting the DJ as a
participant) converge on one deterministic rule — the DJ auto-responds while exactly one human (the owner) is
present, and is mention-only once two or more humans are present. The mention rule applies to every human in the
room, including the owner. Presence changes are handled as guests join or leave.

Recorded from Jason Williams in conversation on 20 December 2026 (Australia/Sydney):

- Real music is the product priority: DJs propose real songs and rooms must queue and play them end to end; the
  real-playback obligations deferred from Phase 4 land in this phase ahead of the chat merge units.
- Remove the synth tier completely: no synth-loop audio and no fictional catalogue as playable content. This
  supersedes the Phase 4 resolution retaining the fictional catalogue as an offline/development fallback.
- Chat persistence is important: party chat messages are persisted, with a migration and deletion controls.
- Guests are invited by the user and can interact with the DJ: invited guests address the room's active DJ under
  the same mention rules; guests do not summon their own DJs into the room.

## 📦 Scope and non-goals

**In scope (Phase 5):**

- Real-track room contract: rooms, queues and requests carry resolved Spotify tracks; the catalogue-only
  `isPlayable` gate is replaced by a policy gate; the fictional catalogue and synth engine are removed completely
  from `api` and `ui`.
- Web Playback SDK in-browser device lifecycle with a session-authenticated short-lived player-token exchange
  endpoint, the OAuth re-consent path and playback error-contract discrimination (closes issue #120).
- Real-track room experience UI with attribution, guest playback tiers and guest-context e2e coverage for
  custom-DJ-hosted rooms (closes issue #139).
- Party chat persistence: migration, repository, retention limits and deletion controls for chat messages.
- Schema definitions in `shared/src/index.ts` for `DjChatMessage` (human and DJ senders, room binding, parsed
  mentions), `DjChatResponse`, `MusicalConnection`, and the WebSocket frame envelope.
- A WebSocket chat surface in `api`: session-authenticated connections, room-scoped channels bound to the persisted
  rooms and memberships from Phase 3, message relay between listeners and the DJ pipeline, human presence counting,
  and per-connection rate limits. This is the app's first WebSocket surface.
- DJ addressing policy: `@<dj name>` mention parsing against the room's active DJ (including arbitrary renamed names
  from Phase 4), solo-room auto-addressing, and mention-only behaviour once two or more humans are present.
- Multi-turn conversational processing with the active DJ personality prompts (standard plus custom, per Phase 4).
- Structured action and connection parsing: track recommendations, transition reasoning, and verifiable evidence citation.
- Interactive chat drawer component in Next.js UI (`ui/app/`) with WebSocket client, reconnection handling and a
  mention affordance.
- Fallback rotation when conversational inference fails or times out.

**Out of scope:**

- WebSocket transport for playback or queue synchronisation; those surfaces remain polling-based and are a separate
  later decision.
- Cloud deployment and CI/CD (Phase 6).

**Dependencies:** Phase 3 persisted rooms, memberships and invitations; Phase 4 DJ names, prompts and the real-song
proposal pipeline; Phase 2 MU6 `track_plays` genre labels as one permitted discovery evidence source; the Phase 4
"Forward obligations disposition and Web Playback SDK device lifecycle deferral" deviation recorded on PR #134,
which defers the SDK device lifecycle, re-consent (#120) and the synth-tier disposition to this phase; PR #134 merged.

## 📜 Preserved contracts and invariants

- Spotify data remains strictly display-only and is never model input, consistent with the Phase 4 re-scope.
- Chat access is room-membership scoped: only registered members who host or have joined the room may read or send;
  any cross-room or non-member leak is a defect requiring scope-leak test coverage.
- Chat content — including mentions, guest messages and custom prompts — is untrusted input. Chat input cannot
  override room permissions; queue mutations still respect host authority and the Phase 4 user-confirmed queuing flow.
- DJ suggestions are real songs resolved through the Phase 4 Spotify Search and Web Playback pipeline. The
  fictional catalogue is removed completely (owner direction, 20 December 2026); deterministic fallbacks operate
  over resolved real tracks and requests, never over fictional content, and the fallback source is a recorded
  design decision of MU0a.
- Real-track playback is sequential and user-confirmed; no segueing or mixing (Developer Policy III.7). Streaming
  is Premium-gated (IV.1); every non-Premium, non-allowlisted, unresolved or preview-less path lands in an honest
  labelled state rather than failing silently.
- Spotify metadata (search results, previews, recent plays, liked songs) never becomes model input (III.13–III.14);
  `ui` never holds provider secrets — the SDK receives short-lived player tokens only through the
  session-authenticated exchange endpoint.
- Factual claims must cite verifiable evidence IDs (MusicBrainz/ListenBrainz CC0 sources); anything else is labelled
  generated flavour.
- Cross-participant connection discovery uses only evidence each participant has permitted for party sharing, per the
  `AGENTS.md` boundary keeping private listening history separate from party context.
- Only the room's active DJ (the host's selected DJ) is present and addressable in room chat; guests' own DJs do not
  join the room. Confirmed by owner direction on 20 December 2026: invited guests interact with the room's active DJ.

## 🧩 Merge units

Execution order: **MU0a → MU0b → MU0c → MU1 → MU1b → MU2 → MU3 → MU4 → MU5**.

### 📝 🎧 MU0a · Real-track room contract and synth removal

- **Status:** 📝 Pending Approval
- **Scope:** Extend `shared/src/index.ts` so room state, queues and requests carry resolved real tracks (Spotify URI, preview URL, display metadata, attribution) instead of catalogue IDs; replace the catalogue-only `isPlayable` gate on `POST /api/party/current` and `POST /api/party/requests` with a policy gate over resolved tracks; persist real-track identifiers in room and queue state (migrations where the existing schema does not accommodate them); record real plays in `track_plays` telemetry with provider source; redesign the deterministic fair-rotation fallback for a catalogue-free room and record the chosen fallback source as a design decision in the plan; remove the fictional catalogue and synth programme construction from `api` (`api/src/providers`, `api/src/dj`), keeping demo-mode resolution simulation; state the replacement room-entry and queue-seeding flow explicitly before implementation.
- **Acceptance criteria:** a resolved real song can become the room's current track and renders for host and guests; guests request resolved real tracks; revision-conflict and host-authority behaviour is unchanged; unresolved proposals fall back deterministically without fictional content; no Spotify metadata reaches the model; demo mode still functions with simulated resolution.
- **Required validation:** red-first API integration tests for real-track current/requests (positive authorisation, negative authorisation, room scope-leak), contract tests for the extended schemas, fallback-determinism unit tests, and migration reversibility tests where migrations are added.

### 📝 🔊 MU0b · Player token exchange, Web Playback SDK device lifecycle and re-consent

- **Status:** 📝 Pending Approval
- **Scope:** Add a session-authenticated `GET /api/spotify/player-token` endpoint issuing short-lived player tokens so `ui` never holds provider secrets; instantiate the Web Playback SDK `Player` with full device lifecycle (connect, ready, player-state and error listeners, volume, disconnect and cleanup on sign-out and room exit); wire the SDK `device_id` into `POST /api/spotify/play`; deliver the OAuth re-consent path for sessions created before the scope expansion; discriminate playback failures — 404 no-active-device, 429 rate-limit, 403 insufficient-scope/Premium, upstream 5xx — closing issue #120.
- **Acceptance criteria:** Premium allowlisted users play audio in-browser through the SDK device; non-Premium, no-device and insufficient-scope states produce honest labelled outcomes and a re-consent prompt; the token endpoint returns only short-lived tokens bound to the requesting session; sign-out and room exit dispose of the player cleanly.
- **Required validation:** red-first security tests for the token endpoint (positive authorisation, negative authorisation, cross-account scope-leak), error-contract discrimination unit tests, re-consent integration tests, and demo-mode e2e coverage with a mocked SDK.

### 📝 🎛️ MU0c · Real-track room experience UI and synth excision

- **Status:** 📝 Pending Approval
- **Scope:** Rebuild the room view around real tracks: Queue action for resolved real-song recommendations (today the button renders only on catalogue matches in `ui/app/page.tsx`), room and queue rendering of real-track metadata with Spotify attribution, artwork independent of catalogue colour/root fields, removal of the synth engine (`playLoop`) and the static demo disclaimer copy, guest playback tiers (Audio Preview Clip → honest labelled "playback unavailable" state), and guest-context e2e journeys covering custom-DJ-hosted rooms (closes issue #139).
- **Acceptance criteria:** a host queues a resolved real song and the room transitions to it with announcement sequencing intact; guests see real-track metadata with attribution and receive their labelled playback tier; every playback mode is honestly labelled; demo mode renders simulated resolution without implying live streaming.
- **Required validation:** component tests for real-track rendering and fallback tiers; Playwright journeys for the host real-track queue transition, the guest view of a real-track room including custom-DJ hosting, and the demo-mode journey.

### 📝 🌉 MU1 · WebSocket party chat transport and presence

- **Status:** 📝 Pending Approval
- **Scope:** Add the WebSocket chat surface to `api`: session-authenticated connections (hashed session keys per Phase 2 MU7), room-scoped channels bound to persisted rooms and memberships, relay of human-to-human and DJ messages, human presence counting per room, per-connection rate limits, and the shared message/frame schemas in `shared/src/index.ts`.
- **Acceptance criteria:** Only room members can connect, read and send; non-members are rejected; presence reflects the humans currently joined; messages reach every room participant including the DJ pipeline entry point; disconnect and reconnect behave cleanly; rate limits reject abuse.
- **Required validation:** Transport integration tests covering positive authorisation, negative authorisation and room scope-leak, plus a rate-limit/abuse test.

### 📝 🗄️ MU1b · Party chat persistence and deletion controls

- **Status:** 📝 Pending Approval
- **Scope:** Persist party chat messages per owner direction (20 December 2026): reversible migration for a room-scoped chat-messages table, repository layer following the Knex parameterised-query and isolated-test-schema patterns, retention limits, and deletion controls consistent with the privacy invariant (room-scoped deletion on party close, plus user-facing deletion controls); message reads remain room-membership scoped.
- **Acceptance criteria:** messages survive reconnection within a room session and are readable only by room members; retention limits and deletion controls work; the migration runs cleanly up, back and re-run in an isolated test schema.
- **Required validation:** migration reversibility tests, repository scope-leak tests (cross-room and non-member reads rejected), and retention/deletion unit tests.

### 📝 🧠 MU2 · Conversational DJ engine and addressing policy

- **Status:** 📝 Pending Approval
- **Scope:** Build the OpenRouter conversational chat pipeline with the active DJ persona (Phase 4 standard and custom prompts), structured action parsing, and the deterministic addressing policy: `@<dj name>` mention parsing normalised against the DJ's current arbitrary name, auto-addressing while exactly one human is present, mention-only once two or more humans are present, chat text treated as untrusted input with injection mitigation, bounded output tokens, and deterministic fallback rotation.
- **Acceptance criteria:** DJ replies in character when addressed and stays silent on unaddressed party chatter; addressing mode follows presence changes; renamed DJs remain addressable; suggestions validate against the real-song resolution path; failures fall back deterministically.
- **Required validation:** Unit tests in `api/src/dj/dj.test.ts` covering mention parsing, solo auto-addressing, mention-only with two or more humans, renamed-DJ mentions, silence on unaddressed messages, and prompt-injection guard cases.

### 📝 🔗 MU3 · Unexpected connection discovery engine

- **Status:** 📝 Pending Approval
- **Scope:** Implement cross-participant connection discovery finding common ground (such as shared covers or cross-genre roots) between listeners, using only party-permitted evidence: ListenBrainz CC0 data, MusicBrainz metadata, and Phase 2 MU6 `track_plays` genre labels.
- **Acceptance criteria:** Identifies and explains verifiable musical links with evidence citations; returns a structured connection card; never draws on unshared private history.
- **Required validation:** Test case verifying the Kelly Clarkson ↔ A Day to Remember _Since U Been Gone_ cover link.

### 📝 💬 MU4 · Interactive room chat panel UI

- **Status:** 📝 Pending Approval
- **Scope:** Implement the live chat drawer in `ui/app/page.tsx`: WebSocket client with reconnection handling, party message stream with sender attribution (human or DJ), `@<dj name>` mention input affordance, typing indicator, and one-click action cards.
- **Acceptance criteria:** Host and guests can chat with each other and address the DJ; DJ replies appear only per the addressing rules; "Queue suggestion" action cards queue through the user-confirmed flow; the panel recovers from socket drops.
- **Required validation:** Component tests and Playwright browser journey checks with host and guest in separate contexts (`tests/e2e`).

### 📝 📋 MU5 · Verification and Phase 5 evidence record

- **Status:** 📝 Pending Approval
- **Scope:** Run the full verification suite (`npm run check` and `npm run test:e2e`), record evidence, and transition Phase 5 to `🟢 Complete`.
- **Acceptance criteria:** All tests pass, build succeeds, and documentation is updated.
- **Required validation:** `npm run check`, `npm run test:e2e`.

## 📊 Verification matrix

| Evidence required                                                              | Merge unit | Current state       |
| ------------------------------------------------------------------------------ | ---------- | ------------------- |
| Real-track room contract; catalogue and synth removed                          | MU0a       | 📝 Pending Approval |
| Player token exchange, SDK device lifecycle, re-consent (#120)                 | MU0b       | 📝 Pending Approval |
| Real-track room UI, guest fallback tiers, guest e2e (#139)                     | MU0c       | 📝 Pending Approval |
| Membership-scoped WebSocket party chat transport with presence                 | MU1        | 📝 Pending Approval |
| Persisted party chat with retention and deletion controls                      | MU1b       | 📝 Pending Approval |
| DJ addressing policy: solo auto-address, mention-only with guests, renamed DJs | MU2        | 📝 Pending Approval |
| Grounded unexpected connection discovery (_Since U Been Gone_)                 | MU3        | 📝 Pending Approval |
| Chat panel UI with mentions, action cards and user-confirmed queuing           | MU4        | 📝 Pending Approval |
| Full test suite green (`check` + `e2e`)                                        | MU5        | 📝 Pending Approval |

## ⚠️ Risks and unresolved decisions

- **Chat latency:** Bounding output tokens and providing instant typing indicators keeps the conversational flow responsive.
- **Mention ambiguity with arbitrary names:** Phase 4 allows any DJ name, so a name could collide with ordinary words ("everyone", "thanks"). Mitigation: normalised exact-name matching plus an explicit mention affordance in the UI; edge cases are covered by MU2 tests.
- **Presence flapping:** brief disconnects change the human count and therefore the addressing mode. MU1 must define a settled-presence rule (for example a short grace window) before the DJ switches between auto and mention-only behaviour.
- **Inference cost and abuse:** party guests can repeatedly mention the DJ. Per-room and per-user inference budgets with rate limiting are required (MU1 transport limits, MU2 pipeline limits).
- **WebSocket scale-out:** a single local process is sufficient now; horizontal scaling in later delivery needs sticky sessions or a pub/sub layer. Recorded for Phase 6 review, not solved here.
- **Resolved — chat persistence:** owner direction 20 December 2026 — party chat is persisted; MU1b adds the migration, retention limits and deletion controls.
- **Resolved — addressable DJs:** owner direction 20 December 2026 — guests are invited by the user and interact with the room's active DJ under the mention rules; guests do not summon their own DJs into a party.
- **Resolved — catalogue fallback:** owner direction 20 December 2026 — the synth tier and fictional catalogue are removed completely, superseding the Phase 4 resolution retaining them as an offline/development fallback. When Spotify resolution fails, MU2 and MU4 validate suggestions against the deterministic real-track fallback recorded in MU0a.
- **Demo-mode audio after synth removal:** Evaluator Demo Mode cannot call Spotify and synth audio is removed, so demo parties will have simulated resolution and metadata without playable audio unless a preview-tier simulation is added. MU0c must label this honestly; the reviewer-experience impact is recorded for owner awareness.
- **Preview availability:** Spotify `preview_url` is frequently null; after synth removal the fallback tier ends at an honest labelled "playback unavailable" state rather than audio.
- **Fallback source design point:** with the catalogue removed, deterministic fair rotation needs a new source (for example recently resolved tracks, queued requests and play history). The choice is recorded in MU0a and must never draw Spotify metadata into model input.
- **Room-model redesign breadth:** the programmes/shows room-entry flow is built on the fictional catalogue; removing it changes how a room starts and how queues are seeded. MU0a and MU0c must state the replacement flow explicitly before implementation.
- **Token-exchange surface:** a new endpoint issuing playback tokens is security-sensitive; least privilege (short-lived, session-bound, minimal scopes) and red-first negative tests are mandatory.
- **Dependency on PR #134:** the Phase 4 deviation register hosting the deferred obligations lands with PR #134; MU0 execution requires that merge.

## 📝 Deviations

### WebSocket party chat and DJ addressing rules (pre-approval re-scope)

- Date: 2026-12-19 09:40 Australia/Sydney
- Recorded by: Oz agent (Warp)
- Deviation: This plan was re-scoped before any approval or implementation. The 18 December 2026 preparation draft's REST endpoint `POST /api/party/dj/chat` and four-MU structure are replaced by a WebSocket party chat transport, presence-driven DJ addressing rules and a five-MU structure, per the requirements record above.
- Reason: Jason Williams directed the WebSockets chat panel, party-wide chat and `@<dj name>` addressing rules in conversation on 19 December 2026.
- Impact: The parent-plan Phase 5 scope and evidence rows still describe the pre-chat scope and now diverge; Phase 3 rooms/memberships and Phase 4 DJ names become explicit dependencies; this introduces the app's first WebSocket surface.
- Remedy: A parent-plan deviation is recorded in `encore.md`; implementation remains gated on explicit approval of this re-scoped plan.
- Requires re-approval: yes
- Re-approved by: Pending
- Re-approved date: Pending

### Real-playback MU0 group, complete synth removal, chat persistence and guest DJ interaction (pre-approval re-scope)

- Date: 2026-12-20 10:58 Australia/Sydney
- Recorded by: Oz agent (Warp)
- Deviation: This plan was re-scoped again before any approval or implementation. The Phase 4 real-playback obligations (Web Playback SDK device lifecycle and token exchange, synth-tier disposition, and OAuth re-consent under issue #120) are hosted here as a leading MU0 group — MU0a real-track room contract and synth removal, MU0b player token exchange and SDK device lifecycle, MU0c real-track room experience UI (absorbing issue #139) — executing before the chat merge units, and party chat persistence moves into scope as MU1b. The synth tier and fictional catalogue are removed completely, superseding item 2 of the Phase 4 "Forward obligations disposition and Web Playback SDK device lifecycle deferral" deviation recorded on PR #134 (full multi-track Web Audio synthesis, previously deferred to this phase) and the Phase 4 resolution retaining the catalogue as an offline/development fallback. Invited guests interact with the room's active DJ.
- Reason: Jason Williams directed real music as the product priority, complete removal of the synth tier, chat persistence, and guest interaction with the DJ in conversation on 20 December 2026.
- Impact: Five merge units become nine; Evaluator Demo Mode loses playable audio and must be honestly labelled; the room-entry and fallback flows require redesign around a catalogue-free room; the parent-plan Phase 5 scope and evidence rows diverge further; a parent-plan deviation is recorded in `encore.md`.
- Remedy: Parent-plan deviation recorded; implementation remains gated on explicit approval of this re-scoped plan.
- Requires re-approval: yes
- Re-approved by: Jason Williams
- Re-approved date: 2026-12-20 11:06 Australia/Sydney
