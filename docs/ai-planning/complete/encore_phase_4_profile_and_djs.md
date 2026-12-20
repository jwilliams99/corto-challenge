# 🎵 Encore phase 4 user profile and custom DJs plan

Created: 2026-12-18 15:55 Australia/Sydney
Completed: 2026-12-20 Australia/Sydney
Approved by: Jason Williams
Approved date: 2026-12-19 Australia/Sydney
Mirrors: None

This document breaks Phase 4 of [`encore.md`](../encore.md) into bounded merge units,
acceptance criteria and required validation. Where this document and the parent plan differ, the parent plan
is authoritative until the deviation process reconciles them.

## 📌 Requirements record (19 December 2026)

Jason Williams directed in conversation on 19 December 2026: no fictional catalogue — DJs propose real songs and Spotify
is the playback engine; every DJ carries a standard genre-continuity prompt; users add custom prompts per DJ (for example
a heavy-metal persona that announces each song with interesting facts); maximum 3 DJs per user; DJs can be renamed to any
arbitrary name; song history is saved per user (delivered by Phase 2 MU6). The design constraints below follow the fresh
Spotify terms review of 18 December 2026 (Developer Policy III.3, III.7, III.13–III.14, IV.1 and the access tiers).

## 🟢 Phase status

🟢 Complete

Phase 4 was approved by Jason Williams on 19 December 2026 Australia/Sydney and completed on 20 December 2026 Australia/Sydney.
Phase 4 followed the merged completion of Phase 3 ([`encore_phase_3_room_queue_persistence.md`](encore_phase_3_room_queue_persistence.md)).
All merge units are complete and merged to main:

- MU1: Profile and custom DJ schema migration (max 3 DJs) merged via PR #97 (commit `c8a6c38`).
- MU2: Profile generation & DJ management API merged via PR #104 (commit `2fe0b31`).
- MU2b: Liked songs sync, DJ telemetry & track muting merged via PR #110 (commit `de1ada9`).
- MU3: Real-song proposals, genre continuity and prompt integration merged via PR #112 (commit `c35f475`).
- MU4: Spotify resolution and Web Playback engine merged via PR #118 (commit `6800226`).
- MU5: Announcements and presentation merged via PR #126 (commit `f01af8f`).
- MU6: Profile & DJ management UI merged via PR #134 (commit `9248633`).

Obligations deferred at close-out are hosted by the Phase 5 plan ([`encore_phase_5_conversational_dj.md`](../encore_phase_5_conversational_dj.md)) per the recorded deviations: Web Playback SDK device lifecycle and player-token exchange (MU0b, absorbing the issue #120 re-consent path), complete synth-tier removal and the real-track room contract (MU0a), and the real-track room UI with guest-context e2e coverage (MU0c, absorbing issue #139). Issue #138 (`Party.dj` contract type) remains an open non-blocking follow-up.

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

- Reversible migration `0004_user_profiles_and_custom_djs.ts` creating `user_profiles` and `custom_djs` tables.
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

## 🚦 Pre-implementation gates

### 🔎 Prior-art and reuse check

- **Existing modules reused:** `api/src/db/connection.ts`, `api/src/auth.ts`, `api/src/repositories/track-play-repository.ts`, `api/src/providers/index.ts`, `shared/src/index.ts`.
- **New abstractions introduced:** `0004_user_profiles_and_custom_djs.ts`, `KnexProfileRepository`, `KnexDjRepository`.
- **Existing patterns preserved:** Knex parameterised queries, isolated test schemas (`searchPath`), composite unique constraints, strict Zod schema validation.

### 🛡️ Threat model

- **Assets at risk:** User musical profiles, custom DJ personality prompts, Spotify Web Playback session tokens.
- **Threats:** Prompt injection through custom DJ prompts, exceeding the 3-DJ quota via race conditions, ingesting restricted Spotify content into model prompts (Spotify Developer Terms breach).
- **Mitigations:**
  - Hard database-level constraint / trigger enforcing `count(*) <= 3` active custom DJs per account.
  - Custom DJ prompts treated as untrusted data within the system prompt boundary with strict input length caps and sanitisation.
  - Architectural data boundary: Spotify Search and Web Playback metadata is display/playback only; model inputs derive strictly from ListenBrainz/MusicBrainz CC0 data and in-app play history genre tags.

## 🧩 Merge units

Execution order: **MU1 → MU2 → MU2b → MU3 → MU4 → MU5 → MU6**.

### ✅ 🗄️ MU1 · Profile and custom DJ schema migration (max 3 DJs)

### Status

✅ Complete

### Implementation steps

- Step: P4.1
  Status: ✅ Complete
  Implementation action: Create reversible migration `0004_user_profiles_and_custom_djs.ts` creating `user_profiles` and `custom_djs` tables with foreign key cascades, unique indexes, and a database-level trigger or check constraint guaranteeing at most 3 active custom DJs per account.
  Verification action: Run `node --test api/src/db/migrations.test.ts` asserting table and column creation, 4th-insert constraint rejection in PostgreSQL, and clean rollback.
  Evidence: PR #97, merge commit `c8a6c38`; migration `0004_user_profiles_and_custom_djs.ts`, database trigger `check_max_djs_per_account` with parent-row locking rejecting 4th insert and concurrent race bypass in `api/src/db/migrations.test.ts`, 93 tests passing cleanly, Playwright e2e green.

### Validation boundary

- Reversible migration up, rollback, and re-run pass cleanly in an isolated test schema.
- Database constraint or trigger rejects any attempt to insert a 4th custom DJ for a single account.
- `npm run check` and `npm run test:e2e` pass cleanly.

### Merge boundary

- PR #97 merged to `main` (commit `c8a6c38`).

### ✅ 👤 MU2 · Profile generation & DJ management API

### Status

✅ Complete

### Implementation steps

- Step: P4.2
  Status: ✅ Complete
  Implementation action: Implement `ProfileRepository` and `DjRepository`; add CRUD endpoints for managing custom DJs including arbitrary renaming; validate inputs with Zod schemas enforcing the 3-DJ cap and name validation. Taste fingerprints derive only from permitted sources.
  Verification action: Run `node --test api/src/api.test.ts` and `api/src/repositories/repositories.test.ts`.
  Evidence: PR #104 merged to `main` (commit `2fe0b31`); `KnexProfileRepository` and `KnexDjRepository` implemented with in-memory parity, endpoints `GET /api/profile`, `GET /api/djs`, `POST /api/djs`, `PUT /api/djs/:id`, `DELETE /api/djs/:id` wired into `api.ts` and `server.ts`, arbitrary renaming and 3-DJ limit validation verified, scope-leak isolation, 409 Conflict duplicate name rejection, and centralized `MAX_CUSTOM_DJS_PER_ACCOUNT = 3` verified; 105 tests passing cleanly, Playwright e2e green.

### Validation boundary

- User can create, rename, update, and delete up to 3 DJs; attempting a 4th returns 400.
- Custom DJ personality prompts are stored securely; names never alter permissions.

### Merge boundary

- PR #104 merged to `main` (commit `2fe0b31`).

### ✅ 🎵 MU2b · Liked songs sync, DJ telemetry & track muting

### Status

✅ Complete

### Implementation steps

- Step: P4.2b
  Status: ✅ Complete
  Implementation action: Create migration `0005_liked_songs_telemetry_and_muted_tracks.ts`; update Spotify OAuth scopes to include `user-library-read`; add repositories and endpoints for syncing Spotify liked songs, capturing DJ curation telemetry (recommend, accept, skip), and muting/unmuting tracks; integrate mute filtering into DJ candidate selection (`recommendNext` and `fairRotation`).
  Verification action: Run `node --test api/src/db/migrations.test.ts`, `api/src/api.test.ts`, `api/src/repositories/repositories.test.ts`, and `api/src/dj/dj.test.ts`.
  Evidence: PR #110 merged to `main` (commit `de1ada9`); migration `0005_liked_songs_telemetry_and_muted_tracks.ts`, Spotify OAuth `user-library-read` scope, `LikedSongRepository`, `DjTrackEventRepository`, `MutedTrackRepository` implemented with in-memory and Knex parity, endpoints `POST /api/library/spotify/sync`, `GET /api/library/liked`, `POST /api/party/telemetry`, `POST /api/library/muted`, `GET /api/library/muted`, `DELETE /api/library/muted/:trackId` wired into `api.ts` and `server.ts`, active muted tracks excluded from `recommendNext` and `fallbackRecommendation`; 100 tests passing cleanly, Playwright e2e green.

### Validation boundary

- Reversible migration up, rollback, and re-run pass cleanly in an isolated test schema.
- User can sync liked songs without sending Spotify content to models (display/seed only).
- Curation telemetry (`recommended`, `accepted`, `skipped`) records properly.
- Muted tracks are excluded from both DJ model recommendations and fair rotation.
- `npm run check` passes cleanly with all unit, integration, and migration tests green.

### Merge boundary

- PR #110 merged to `main` (commit `de1ada9`).

### ✅ 🧠 MU3 · Real-song proposals, genre continuity and prompt integration

### Status

✅ Complete

### Implementation steps

- Step: P4.3
  Status: ✅ Complete
  Implementation action: Layer genre-continuity baseline under custom persona prompts; update `recommendNext` to propose real songs (title, artist, reason) grounded in MusicBrainz/ListenBrainz CC0 evidence and in-app play history genre labels.
  Verification action: Run `node --test api/src/dj/dj.test.ts`.
  Evidence: PR #112 merged to `main` (commit `c35f475`); `GENRE_CONTINUITY_PROMPT` exported in `shared/src/index.ts`, `recommendationSchema` extended with real-song `title` and `artist`; `recommendNext` in `api/src/dj/openrouter.ts` layers genre continuity under custom DJ persona prompts with strict untrusted data boundaries; `/api/party/recommendation` wires custom DJ prompts, genre history from `track_plays`, and current track metadata; unit and integration tests passing cleanly in `api/src/dj/dj.test.ts` and `api/src/api.test.ts`, 109 tests passing cleanly, Playwright e2e green.

### Validation boundary

- Proposals name real songs with grounded reasons.
- Prompts cannot alter permissions or bounds; fallback remains deterministic.

### Merge boundary

- PR #112 merged to `main` (commit `c35f475`).

### ✅ 👤 MU4 · Spotify resolution and Web Playback engine

### Status

✅ Complete

### Implementation steps

- Step: P4.4
  Status: ✅ Complete
  Implementation action: Implement server-side resolution of validated real-song proposals to Spotify track URIs via Search API; integrate user-confirmed playback triggering with labelled preview and synth fallbacks (browser Web Playback SDK Player device lifecycle deferred to MU6).
  Verification action: Integration tests with mocked Search API and browser e2e checks.
  Evidence: PR #118 merged to `main` (commit `6800226`); `resolveSpotifyTrack` implemented in `api/src/providers/index.ts` with title and artist match verification querying Spotify Search API; server-side resolution integrated in `/api/party/recommendation` with clean fallback to fair rotation on unresolved proposals; demo mode guards ensure evaluator demo mode recommendations retain model source without doomed external Spotify calls; endpoints `POST /api/spotify/resolve` and `POST /api/spotify/play` wired with `playSpotifyInputSchema` (URI pattern validation) and 404/403 error discrimination; Spotify OAuth scopes updated for streaming and player control; client-side `initiateTrackPlayback` controller and SDK loader added in `ui/app/spotify-player.ts` with real Audio preview playback and stop control; party UI in `ui/app/page.tsx` displays Spotify resolution badge and wires user-confirmed playback into queue button; unit and integration tests passing cleanly across 14 suites (121 tests passing cleanly), Playwright e2e green exercising resolution and playback.

### Validation boundary

- Proposed real song resolves on Spotify Search and triggers user-confirmed playback (Audio Preview Clip or Spotify playback API) with labelled fallbacks.
- Unresolved proposals fall back cleanly; no Spotify metadata reaches the model.

### Merge boundary

- PR #118 merged to `main` (commit `6800226`).

### ✅ 📣 MU5 · Announcements and presentation

### Status

✅ Complete

### Implementation steps

- Step: P4.5
  Status: ✅ Complete
  Implementation action: Implement pre-song DJ announcements: displayed announcement text plus optional browser speech synthesis with a voice-off toggle.
  Verification action: Component tests and browser journey check with mocked model output.
  Evidence: PR #126 merged to `main` (commit `f01af8f`); `ui/app/announcements.ts` and `ui/app/announcements.test.ts` implementing `formatAnnouncement` (incorporating track title), `playAnnouncement`, `cancelAnnouncement`, and `executeQueueTransition` with Web Speech API integration; pre-song announcement sequencing ensures speech finishes or cancels on timeout/abort before track audio begins; prior preview and synth audio is explicitly halted before speech starts; queue generation guards and `executeQueueTransition` sequencing ensure track state updates before new audio starts so preview clips are never prematurely silenced; voice-off toggle silences speech immediately; party UI in `ui/app/page.tsx` displays announcement banner and voice toggle; 130 tests passing cleanly, Playwright e2e green exercising announcement presentation and voice toggle.

### Validation boundary

- Announcements appear before track playback starts without overlapping Spotify audio.
- Voice-off toggle silences speech.

### Merge boundary

- PR #126 merged to `main` (commit `f01af8f`).

### ✅ 🖥️ MU6 · Profile & DJ management UI

### Status

✅ Complete

### Implementation steps

- Step: P4.6
  Status: ✅ Complete
  Implementation action: Add UI screens for viewing user taste fingerprint, listing active DJs (with 3-slot indicator), creating/renaming/editing custom DJ prompts, and selecting room DJ.
  Verification action: Component tests and Playwright browser journey check.
  Evidence: PR #134 merged to `main` (commit `9248633`); ui/app/page.tsx, ui/app/logic.ts, and ui/app/style.css adding dedicated Profile & DJs view displaying user musical taste fingerprint, discovery posture, and genre affinities; 3-slot custom DJ indicator and list with inline rename and delete using centralized MAX_CUSTOM_DJS_PER_ACCOUNT; creation form enforcing 3-slot quota; host room DJ selector integrating custom DJs alongside presets with non-negative programme index resolution and harmonized brief copy; Spotify track attribution backlinks; 133 tests passing cleanly — independent reviewer observed `npm run check` exit 0 at head `b0fcdbe` (133/133 tests, jscpd Total 0.82%, build clean) — and Playwright e2e green, reviewer-observed exit 0 at `58a3059` (head `b0fcdbe` is a docs-only delta with an identical code tree), exercising host-side profile and custom-DJ journeys (including host-action persistence of a custom room DJ across track changes, plus the preset-hosted guest journey; guest-side coverage while a custom DJ hosts is deferred under issue #139).

### Validation boundary

- User can view profile, manage and rename up to 3 custom DJs, and select any of their DJs to host a room.

### Merge boundary

- PR #134 merged to `main` (commit `9248633`).

## 📊 Verification matrix

| Evidence required                             | Merge unit | Current state |
| --------------------------------------------- | ---------- | ------------- |
| Max 3 DJs database constraint enforcement     | MU1        | ✅ Complete   |
| DJ CRUD and rename endpoints with validation  | MU2        | ✅ Complete   |
| Liked songs sync, DJ telemetry & track muting | MU2b       | ✅ Complete   |
| Real-song proposals with genre continuity     | MU3        | ✅ Complete   |
| Spotify resolution and Web Playback journey   | MU4        | ✅ Complete   |
| Announcements with voice-off and labelling    | MU5        | ✅ Complete   |
| Profile and DJ management UI flow             | MU6        | ✅ Complete   |

## ⚠️ Risks and unresolved decisions

- **Prompt injection in custom DJ prompts:** Mitigated by treating custom prompt text as untrusted data within the system prompt boundary.
- **Developer Policy III.3 (AI agents):** The policy prohibits creating “an agent or assistant (including any AI agent or AI assistant)”. Whether an AI DJ that proposes and queues Spotify playback falls within this clause is unresolved; Spotify does not pre-approve apps through community channels. Mitigation: proposals are user-confirmed before queuing (AI-proposed, user-controlled). Residual risk is recorded in the parent-plan deviation and owned by Jason Williams.
- **Licence termination blast radius:** Breach terminates Spotify API licences automatically and without notice; Spotify sign-in is the sole account path, so a breach would disable the whole product.
- **Access tiers:** Streaming requires Premium (Policy IV.1); Development Mode caps the app at roughly 25 allowlisted users, so guest playback cannot be guaranteed for public reviewers. Fallbacks: Audio Preview Clips and the labelled sample party.
- **Search resolution failures:** Real-song proposals may not resolve to a Spotify track; deterministic fallback and clear labelling are required.
- **Hallucinated facts:** Model claims about real artists must be grounded in MusicBrainz/ListenBrainz evidence or labelled as generated flavour.
- **Decision resolved — fictional catalogue:** Retained strictly as an offline/development fallback for non-Premium and non-allowlisted users and Evaluator Demo Mode, while real songs resolved via Spotify Search serve as the primary curation and playback path.

## 📝 Deviations

### Forward obligations disposition and Web Playback SDK device lifecycle deferral

- Date: 2026-12-20T09:46:40+11:00 (2026-12-19T22:46:40Z)
- Recorded by: Oz agent (Warp)
- Deviation: Formally reconciles and supersedes the MU4 deferral ("Spotify Web Playback SDK device lifecycle deferral to MU6") and disposes of all open Phase 4 forward obligations:
  1. **Web Playback SDK in-browser Player device lifecycle & client token exchange**: Formally deferred from MU6 to Phase 5 (`Conversational DJ and live party room`). MU4 and MU6 deliver server-side Search resolution, user-confirmed sequential playback triggering via `POST /api/spotify/play`, Spotify track attribution with open.spotify.com backlinks, and labelled HTML5 Audio preview fallbacks. Deferring the in-browser Web Playback SDK device token lifecycle to Phase 5 preserves the architectural invariant that `ui` never holds provider secrets, awaiting the Phase 5 authenticated ephemeral token exchange endpoint.
  2. **Real audio synthesis for synth-loop tier**: Retained as labelled fallback stubs in Phase 4; full multi-track Web Audio synthesis is deferred to Phase 5.
  3. **Spotify attribution & backlinks**: Delivered in MU6 via `https://open.spotify.com/track/...` backlinks and Spotify attribution badges in the room view.
  4. **OAuth re-consent for pre-expansion sessions**: Tracked under Issue #120 and scheduled for delivery in Phase 5.
- Reason: Disposition recorded in commit 1ca32f1 in response to Round 1 review findings; owner approval confirmed by comment on PR #134 (issuecomment-7876909814, posted 2026-12-19T23:46:19Z).
- Impact: Clarifies and reconciles MU6 acceptance criteria with the plan deviation register.
- Requires approval: yes
- Approved by: Jason Williams
- Approved date: 2026-12-20T10:46:19+11:00 Australia/Sydney (2026-12-19T23:46:19Z UTC) — reconciled at Phase 4 close-out from the initially recorded 2026-12-20T10:52:00+11:00 (23:52:00Z) to match the actual timestamp of the owner confirmation comment on PR #134; see the round-3 review's residual Minor finding.

### Spotify Web Playback SDK device lifecycle deferral to MU6

- Date: 2026-12-19 23:25 Australia/Sydney
- Recorded by: Oz agent (Warp)
- Deviation: In MU4, delivered server-side Spotify Search resolution, user-confirmed playback initiation (`POST /api/spotify/play`), and labelled HTML5 Audio preview clip fallbacks. Deferred in-browser Web Playback SDK `Player` device lifecycle instantiation and browser token exchange to MU6 (`Profile & DJ management UI`), where full DJ room UI controls are built, to maintain the architectural boundary prohibiting secrets in client code.
- Reason: Preserving the AGENTS.md invariant that `ui` never holds provider secrets, avoiding premature browser token leaks before dedicated UI token exchange is built in MU6.
- Impact: MU4 validates resolution and user-confirmed playback triggering; full SDK device management lands in MU6.
- Requires approval: yes
- Approved by: Jason Williams
- Approved date: 2026-12-19 Australia/Sydney

### Spotify liked songs, DJ curation telemetry and track muting (Phase 4 Extension)

- Date: 2026-12-19 20:55 Australia/Sydney
- Recorded by: Oz agent (Warp)
- Deviation: Jason Williams directed an immediate Phase 4 extension to capture user liked songs from Spotify, capture DJ curation interactions (recommended, accepted, skipped), and add a feature to "Mute the track" (exclude specific tracks permanently or temporarily from DJ suggestions and fair rotation). Added as MU2b with migration `0005_liked_songs_telemetry_and_muted_tracks.ts`.
- Reason: User product direction on 19 December 2026.
- Impact: Requires `user-library-read` OAuth scope on Spotify sign-in; adds `liked_songs`, `dj_track_events`, and `muted_tracks` tables; candidate filtering in `recommendNext` and `fairRotation` must exclude active muted tracks.
- Requires approval: yes
- Approved by: Jason Williams
- Approved date: 2026-12-19 20:55 Australia/Sydney

### Re-scope to real-song proposals and Spotify playback

- Date: 2026-12-19 09:40 Australia/Sydney
- Recorded by: Oz agent (Warp)
- Deviation: Phase 4 re-scoped per owner direction — DJs propose real songs resolved via Spotify Search and played through the Web Playback SDK; the fictional synth catalogue ceases to be the primary experience; announcements and arbitrary renaming added; merge units restructured from 4 to 6 (document was preparation-only, no completed steps affected).
- Reason: Jason Williams's product direction in conversation on 19 December 2026, recorded with the fresh Spotify terms review findings (Developer Policy III.3, III.7, III.13–III.14, IV.1, access tiers).
- Impact: Parent-plan Audio decision (synth catalogue “while rights for other recordings are unresolved”), `api/src/providers` catalogue boundaries, DJ validation pipeline, UI player (Web Audio synth to Web Playback SDK plus fallbacks), Phase 5 conversational DJ assumptions.
- Requires approval: yes — satisfied: Jason Williams approved the re-scoped Phase 4 plan (plan header above, 19 December 2026 Australia/Sydney) and re-approved the parent-plan deviation on 2026-12-20 11:06 Australia/Sydney (recorded in [`encore.md`](../encore.md)).
