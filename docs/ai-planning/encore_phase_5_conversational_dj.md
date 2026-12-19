# 🎵 Encore phase 5 conversational AI DJ and unexpected connections plan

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

Phase 5 follows the merged completion of Phase 4 ([`encore_phase_4_profile_and_djs.md`](encore_phase_4_profile_and_djs.md)).
It is prepared here for review and explicit human approval; no Phase 5 implementation may begin until this plan
is approved with its pre-implementation gates confirmed.

## 🎯 Outcome

An interactive conversational AI DJ operating over a WebSocket chat panel in the live party room, with party-wide
chat, music adaptation and connection discovery:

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

## 📦 Scope and non-goals

**In scope (Phase 5):**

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
- Chat history persistence beyond the live room session (open decision below; default is ephemeral).
- Cloud deployment and CI/CD (Phase 6).

**Dependencies:** Phase 3 persisted rooms, memberships and invitations; Phase 4 DJ names, prompts and the real-song
proposal pipeline; Phase 2 MU6 `track_plays` genre labels as one permitted discovery evidence source.

## 📜 Preserved contracts and invariants

- Spotify data remains strictly display-only and is never model input, consistent with the Phase 4 re-scope.
- Chat access is room-membership scoped: only registered members who host or have joined the room may read or send;
  any cross-room or non-member leak is a defect requiring scope-leak test coverage.
- Chat content — including mentions, guest messages and custom prompts — is untrusted input. Chat input cannot
  override room permissions; queue mutations still respect host authority and the Phase 4 user-confirmed queuing flow.
- DJ suggestions are real songs resolved through the Phase 4 Spotify Search and Web Playback pipeline; any fictional
  catalogue fallback remains subject to the parent-plan open catalogue decision.
- Factual claims must cite verifiable evidence IDs (MusicBrainz/ListenBrainz CC0 sources); anything else is labelled
  generated flavour.
- Cross-participant connection discovery uses only evidence each participant has permitted for party sharing, per the
  `AGENTS.md` boundary keeping private listening history separate from party context.
- Only the room's active DJ (the host's selected DJ) is present and addressable in room chat; guests' own DJs do not
  join the room. Recorded as an assumption for owner confirmation.

## 🧩 Merge units

Execution order: **MU1 → MU2 → MU3 → MU4 → MU5**.

### 📝 🌉 MU1 · WebSocket party chat transport and presence

- **Status:** 📝 Pending Approval
- **Scope:** Add the WebSocket chat surface to `api`: session-authenticated connections (hashed session keys per Phase 2 MU7), room-scoped channels bound to persisted rooms and memberships, relay of human-to-human and DJ messages, human presence counting per room, per-connection rate limits, and the shared message/frame schemas in `shared/src/index.ts`.
- **Acceptance criteria:** Only room members can connect, read and send; non-members are rejected; presence reflects the humans currently joined; messages reach every room participant including the DJ pipeline entry point; disconnect and reconnect behave cleanly; rate limits reject abuse.
- **Required validation:** Transport integration tests covering positive authorisation, negative authorisation and room scope-leak, plus a rate-limit/abuse test.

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
| Membership-scoped WebSocket party chat transport with presence                 | MU1        | 📝 Pending Approval |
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
- **Open decision — chat persistence:** party chat is ephemeral per room session by default. Whether messages are persisted (and for how long) awaits an owner decision; persistence would add a migration and deletion controls.
- **Open decision — addressable DJs:** only the room's active DJ joins chat (assumption recorded in the invariants). Whether guests may summon their own DJs into a party awaits an owner decision.
- **Open decision — catalogue fallback:** inherited from the Phase 4 re-scope; affects how MU2 and MU4 validate suggestions when Spotify resolution fails.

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
