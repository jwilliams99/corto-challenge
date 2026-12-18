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

An interactive conversational AI DJ operating in the live party room with music adaptation and connection discovery:

- **Live DJ Chat in the Room**: Hosts and guests can converse directly with the active DJ (preset or custom) via natural language.
- **Dynamic Music Adaptation**: The DJ adapts song choices and running orders based on conversational instructions and audience feedback.
- **Unexpected Connection Discovery**: The signature feature identifying surprising cross-genre or cover-song links
  between participants' histories (specifically demonstrating the _Since U Been Gone_ Kelly Clarkson vs A Day to Remember link).
- **Interactive UI Chat Drawer**: Slide-out in-room chat interface with message stream and one-click action cards ("Queue suggestion", "Accept running order").

## 📦 Scope and non-goals

**In scope (Phase 5):**

- Schema definitions in `shared/src/index.ts` for `DjChatMessage`, `DjChatResponse`, and `MusicalConnection`.
- Endpoint `POST /api/party/dj/chat` processing multi-turn conversational turns with active DJ personality prompts.
- Structured action and connection parsing: track recommendations, transition reasoning, and verifiable evidence citation.
- Interactive chat drawer component in Next.js UI (`ui/app/`).
- Fallback rotation when conversational inference fails or times out.

**Out of scope:**

- Cloud deployment and CI/CD (Phase 6).

## 📜 Preserved contracts and invariants

- Spotify data remains strictly display-only.
- Chat input cannot override room permissions; queue mutations still respect host authority.
- Suggested tracks must belong to the playable catalogue.
- Factual claims must cite verifiable evidence IDs.

## 🧩 Merge units

Execution order: **MU1 → MU2 → MU3 → MU4**.

### 📝 🧠 MU1 · Conversational DJ engine & structured actions

- **Status:** 📝 Pending Approval
- **Scope:** Build OpenRouter conversational chat pipeline with active DJ persona, candidate bounds, and structured action parsing.
- **Acceptance criteria:** DJ replies in character, validates track suggestions against catalogue, and falls back deterministically on errors.
- **Required validation:** Unit tests in `api/src/dj/dj.test.ts`.

### 📝 🌉 MU2 · Unexpected connection discovery engine

- **Status:** 📝 Pending Approval
- **Scope:** Implement cross-participant connection discovery finding common ground (such as shared covers or cross-genre roots) between listeners.
- **Acceptance criteria:** Identifies and explains verifiable musical links with evidence citations; returns structured connection card.
- **Required validation:** Test case verifying Kelly Clarkson ↔ A Day to Remember _Since U Been Gone_ cover link.

### 📝 💬 MU3 · Interactive room chat drawer UI

- **Status:** 📝 Pending Approval
- **Scope:** Implement live chat drawer in `ui/app/page.tsx` with message stream, typing indicator, and one-click action cards.
- **Acceptance criteria:** Users can send instructions, receive replies, and queue suggested tracks directly from chat cards.
- **Required validation:** Component tests and Playwright browser journey check.

### 📝 📋 MU4 · Verification and Phase 5 evidence record

- **Status:** 📝 Pending Approval
- **Scope:** Run full verification suite (`npm run check` and `npm run test:e2e`), record evidence, and transition Phase 5 to `🟢 Complete`.
- **Acceptance criteria:** All tests pass, build succeeds, and documentation is updated.
- **Required validation:** `npm run check`, `npm run test:e2e`.

## 📊 Verification matrix

| Evidence required                                              | Merge unit | Current state       |
| -------------------------------------------------------------- | ---------- | ------------------- |
| Conversational DJ chat with structured actions                 | MU1        | 📝 Pending Approval |
| Grounded unexpected connection discovery (_Since U Been Gone_) | MU2        | 📝 Pending Approval |
| In-room interactive chat UI with action cards                  | MU3        | 📝 Pending Approval |
| Full test suite green (`check` + `e2e`)                        | MU4        | 📝 Pending Approval |

## ⚠️ Risks and unresolved decisions

- **Chat latency:** Bounding output tokens and providing instant typing indicators keeps the conversational flow responsive.

## 📝 Deviations

None recorded.
