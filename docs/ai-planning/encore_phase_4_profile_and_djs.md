# 🎵 Encore phase 4 user profile and custom DJs plan

Created: 2026-12-18 15:55 Australia/Sydney
Completed: Not completed
Approved by: Pending — explicit human approval required
Approved date: Pending
Mirrors: None

This document breaks Phase 4 of [`encore.md`](encore.md) into bounded merge units,
acceptance criteria and required validation. It is **preparation only** and does not
authorise implementation. Where this document and the parent plan differ, the parent plan
is authoritative until the deviation process reconciles them.

## 📌 Requirements record (19 December 2026)

Jason Williams directed in conversation on 19 December 2026: no fictional catalogue — DJs propose real songs and Spotify
is the playback engine; every DJ carries a standard genre-continuity prompt; users add custom prompts per DJ (for example
a heavy-metal persona that announces each song with interesting facts); maximum 3 DJs per user; DJs can be renamed to any
arbitrary name; song history is saved per user (delivered by Phase 2 MU6). The design constraints below follow the fresh
Spotify terms review of 18 December 2026 (Developer Policy III.3, III.7, III.13–III.14, IV.1 and the access tiers).

## 🔵 Phase status

🔵 Not Started
Phase 4 follows the merged completion of Phase 3 ([`encore_phase_3_room_queue_persistence.md`](encore_phase_3_room_queue_persistence.md)).
It is prepared here for review and explicit human approval; no Phase 4 implementation may begin until this plan
is approved with its pre-implementation gates confirmed. Re-scoped on 19 December 2026 to add real-song proposals,
Spotify playback, announcements and renaming per owner direction; the re-scope requires explicit approval and the
parent-plan deviation to be re-approved before implementation.

## 🎯 Outcome

Rich user musical profiling and personalised custom DJs proposing **real songs** played through Spotify, with a hard
constraint of maximum 3 DJs per account:

- **User Musical Profiles**: Synthesised taste fingerprint (top genre affinities, tempo/energy preferences, discovery posture)
  derived from permitted listening data (ListenBrainz and in-app play history) and persisted in PostgreSQL.
- **Custom DJs with Personality Prompts**: Users can create their own AI DJs with arbitrary custom names, style affinities,
  and personality instructions that influence tone, commentary, and song curation. Every DJ carries a standard
  genre-continuity prompt proposing real songs in the same genre as what is being played.
- **Real-Song Playback via Spotify**: Validated proposals are resolved through the Spotify Search API and played via the
  Web Playback SDK for Premium allowlisted users, with labelled fallbacks for everyone else.
- **Announcements**: Each song is announced shortly before it plays, with optional browser speech and a voice-off toggle.
- **Enforced Maximum of 3 DJs**: A strict database-level constraint and API validation rule ensuring no user can
  exceed 3 active DJs.
- **DJ & Profile Management UI**: Dedicated in-app interface allowing listeners to view their musical fingerprint,
  manage and rename their 3 DJs, and select which DJ hosts their party room.

## 📦 Scope and non-goals

**In scope (Phase 4):**

- Reversible migration (next sequential number after Phases 2–3) creating `user_profiles` and `custom_djs` tables.
- Database constraint / trigger enforcing `count(*) <= 3` custom DJs per account ID.
- Schema definitions in `shared/src/index.ts` for `UserProfile`, `CustomDj`, and `CreateDjInput`.
- Endpoints: `GET /api/profile`, `GET /api/djs`, `POST /api/djs`, `PUT /api/djs/:id` (including rename), `DELETE /api/djs/:id`.
- Standard genre-continuity prompt layered with custom DJ personality prompts in the DJ selection logic.
- Real-song proposal output, Spotify Search resolution, and Web Playback SDK playback with user-confirmed queuing.
- Announcements (text plus optional browser speech synthesis, voice-off toggle) with evidence grounding.
- UI tabs/modals for viewing musical profile, managing and renaming up to 3 custom DJs, and playback/voice controls.

**Out of scope (deferred or excluded):**

- Feeding any Spotify content (recent plays, liked songs, search metadata, audio features) to a model — prohibited by
  Developer Policy III.13–III.14.
- Segueing, mixing or crossfading Spotify content — prohibited by Developer Policy III.7.
- Live multi-turn conversational chat drawer (Phase 5).
- Cloud deployment and CI/CD (Phase 6).

## 📜 Preserved contracts and invariants

- A user can never have more than 3 active DJs (hard database and Zod constraint).
- Custom DJ prompts and names cannot alter permissions, access restricted data, or bypass validation bounds.
- Spotify content is never ingested into a model or analysed into profiles (Developer Policy III.13–III.14); imported
  Spotify listening data remains display-only.
- Spotify playback is sequential and user-confirmed; no mixing or segueing (III.7); streaming only for Premium users (IV.1).
- Displayed Spotify metadata carries Spotify attribution and backlinks per the Branding Guidelines.
- Pre-existing default presets (Roxy, Luna, Frankie) remain available as baseline templates, subject to the open
  catalogue decision in Risks.

## 🧩 Merge units

Execution order: **MU1 → MU2 → MU3 → MU4 → MU5 → MU6**.

### 📝 🗄️ MU1 · Profile and custom DJ schema migration (max 3 DJs)

- **Status:** 📝 Pending Approval
- **Scope:** Create reversible migration (next sequential number after Phases 2–3) for `user_profiles` and `custom_djs`
  with foreign keys, uniqueness constraints, and a database-level enforcement check guaranteeing a maximum of 3 DJs per
  account. DJs carry a user-chosen name (arbitrary, validated: trimmed, length-capped, no control characters) and an
  optional custom prompt.
- **Acceptance criteria:** Migration runs up/down cleanly; attempting to insert a 4th DJ fails with a database constraint error.
- **Required validation:** Migration test and constraint failure test against PostgreSQL.

### 📝 👤 MU2 · Profile generation & DJ management API

- **Status:** 📝 Pending Approval
- **Scope:** Implement `ProfileRepository` and `DjRepository`; add CRUD endpoints for managing custom DJs including rename;
  validate all inputs with Zod schemas enforcing the 3-DJ cap and name validation. Taste fingerprints derive only from
  permitted sources (ListenBrainz data and in-app play history from Phase 2 MU6 `track_plays`), never from Spotify data.
- **Acceptance criteria:** User can create, rename and delete up to 3 DJs; attempting a 4th returns 400 with a clear limit
  message; custom DJ personality prompts are stored securely; names never alter permissions.
- **Required validation:** API unit and integration tests in `api/src/api.test.ts`.

### 📝 🧠 MU3 · Real-song proposals, genre continuity and prompt integration

- **Status:** 📝 Pending Approval
- **Scope:** Each DJ carries a standard genre-continuity prompt (“propose real songs in the same genre as what is being
  played”) layered under the user's custom prompt. `recommendNext` proposes real songs (title, artist, reason) grounded in
  model knowledge plus ListenBrainz/MusicBrainz CC0 evidence and the in-app play history's proposal-time genre labels.
  Spotify content (recent plays, liked songs, search metadata, audio features) is never model input. Output validation,
  evidence checks and deterministic fallback are retained; custom prompts are untrusted data within the system-prompt boundary.
- **Acceptance criteria:** Proposals name real songs with grounded reasons; genre continuity derives only from permitted
  signals; invalid, timed-out or stale-revision output falls back deterministically; prompts cannot alter permissions or bounds.
- **Required validation:** DJ unit tests in `api/src/dj/dj.test.ts`, including prompt-injection and fallback cases.

### 📝 🔎 MU4 · Spotify resolution and Web Playback engine

- **Status:** 📝 Pending Approval
- **Scope:** Server-side resolution of validated proposals to Spotify track URIs via the Search API. Resolved metadata is
  used for display (with Spotify attribution and backlinks per the Branding Guidelines) and playback only — never fed back
  to the model. Browser playback via the Web Playback SDK for Premium users; the host confirms each proposal before it is
  queued (user-controlled playback, AI-proposed only). Sequential playback only: no segueing, mixing or crossfading of
  Spotify content (Developer Policy III.7). Non-Premium or non-allowlisted guests fall back to 30-second Audio Preview
  Clips where available, otherwise the labelled sample-party mode.
- **Acceptance criteria:** A proposed real song resolves and plays for a Premium allowlisted user; unresolved proposals
  fall back cleanly; guest fallback is labelled; no Spotify metadata reaches the model; playback is sequential.
- **Required validation:** Integration tests with a mocked Search API, browser e2e for the playback journey, and a negative
  test asserting model inputs exclude Spotify-derived data.

### 📝 📣 MU5 · Announcements and presentation

- **Status:** 📝 Pending Approval
- **Scope:** The DJ announces each song a few seconds before it plays: displayed announcement text plus optional browser
  speech synthesis with a voice-off toggle. Interesting facts about songs and artists are grounded in MusicBrainz/
  ListenBrainz evidence; anything ungrounded is clearly labelled as generated flavour, never presented as fact.
  Announcements complete before playback starts so no speech overlaps Spotify audio (III.7).
- **Acceptance criteria:** Announcements appear (and optionally speak) before track start; voice-off works; grounded and
  generated content are distinguishable; announcements never overlap Spotify audio playback.
- **Required validation:** Component tests and a Playwright browser journey check with mocked model output.

### 📝 🖥️ MU6 · Profile & DJ management UI

- **Status:** 📝 Pending Approval
- **Scope:** Add UI screens for viewing the user taste fingerprint, listing active DJs (with a 3-slot indicator),
  creating/renaming/editing custom DJ prompts, selecting which DJ hosts a room, and playback/voice controls.
- **Acceptance criteria:** User can view their profile, manage and rename their DJs, select any of their 3 DJs to host a
  room, and toggle announcement voice.
- **Required validation:** Component tests and Playwright browser journey check.

## 📊 Verification matrix

| Evidence required                            | Merge unit | Current state       |
| -------------------------------------------- | ---------- | ------------------- |
| Max 3 DJs database constraint enforcement    | MU1        | 📝 Pending Approval |
| DJ CRUD and rename endpoints with validation | MU2        | 📝 Pending Approval |
| Real-song proposals with genre continuity    | MU3        | 📝 Pending Approval |
| Spotify resolution and Web Playback journey  | MU4        | 📝 Pending Approval |
| Announcements with voice-off and labelling   | MU5        | 📝 Pending Approval |
| Profile and DJ management UI flow            | MU6        | 📝 Pending Approval |

## ⚠️ Risks and unresolved decisions

- **Prompt injection in custom DJ prompts:** Mitigated by treating custom prompt text as untrusted data within the system prompt boundary.
- **Developer Policy III.3 (AI agents):** The policy prohibits creating “an agent or assistant (including any AI agent or AI assistant)”. Whether an AI DJ that proposes and queues Spotify playback falls within this clause is unresolved; Spotify does not pre-approve apps through community channels. Mitigation: proposals are user-confirmed before queuing (AI-proposed, user-controlled). Residual risk is recorded in the parent-plan deviation and owned by Jason Williams.
- **Licence termination blast radius:** Breach terminates Spotify API licences automatically and without notice; Spotify sign-in is the sole account path, so a breach would disable the whole product.
- **Access tiers:** Streaming requires Premium (Policy IV.1); Development Mode caps the app at roughly 25 allowlisted users, so guest playback cannot be guaranteed for public reviewers. Fallbacks: Audio Preview Clips and the labelled sample party.
- **Search resolution failures:** Real-song proposals may not resolve to a Spotify track; deterministic fallback and clear labelling are required.
- **Hallucinated facts:** Model claims about real artists must be grounded in MusicBrainz/ListenBrainz evidence or labelled as generated flavour.
- **Open decision — fictional catalogue:** Jason directed that there be no fictional catalogue. The sample-party mode, Evaluator Demo Mode (Phase 2 MU4) and the deterministic fallback currently depend on the six-track synth catalogue. Open decision for Phase 4 approval: retain it only as a labelled fallback for non-Premium/non-allowlisted users, or remove it entirely and redesign those paths.

## 📝 Deviations

### Re-scope to real-song proposals and Spotify playback

- Date: 2026-12-19 09:40 Australia/Sydney
- Recorded by: Oz agent (Warp)
- Deviation: Phase 4 re-scoped per owner direction — DJs propose real songs resolved via Spotify Search and played through the Web Playback SDK; the fictional synth catalogue ceases to be the primary experience; announcements and arbitrary renaming added; merge units restructured from 4 to 6 (document was preparation-only, no completed steps affected).
- Reason: Jason Williams's product direction in conversation on 19 December 2026, recorded with the fresh Spotify terms review findings (Developer Policy III.3, III.7, III.13–III.14, IV.1, access tiers).
- Impact: Parent-plan Audio decision (synth catalogue “while rights for other recordings are unresolved”), `api/src/providers` catalogue boundaries, DJ validation pipeline, UI player (Web Audio synth to Web Playback SDK plus fallbacks), Phase 5 conversational DJ assumptions.
- Requires approval: yes — pending Jason Williams's explicit approval of the re-scoped Phase 4 plan and re-approval of the parent-plan deviation.
