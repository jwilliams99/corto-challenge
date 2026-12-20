# 🎵 Encore implementation plan

**18 December 2026 · MySubscriptions take-home**

| State                                               | Approver       | Approval date                       |
| --------------------------------------------------- | -------------- | ----------------------------------- |
| Phase 1 approved with connected data and OpenRouter | Jason Williams | 18 December 2026 (Australia/Sydney) |

Jason asked to begin, then explicitly moved connected data and OpenRouter into phase 1. He also specified that every user must register with Encore through Spotify sign-in before using the app. This approval covers phase 1 as revised below. Later phases retain their own review boundaries.

## 🎯 Outcome

A Spotify-authenticated Encore user can try a labelled sample listening party without connecting an additional music data source. A real connected account can inspect recent listening data and receive a recommendation generated through OpenRouter from data whose terms permit that use. The app explains the recommendation using checked evidence and falls back to a fair ordering when the model fails. A registered host plays authorised audio in one browser and invites a registered guest to request a song. Concerts and Merch remain visible UI and API stubs.

The sample experience and the connected-data result must be clearly distinguishable. A deterministic playlist or fictional history cannot satisfy the connected AI requirement.

## 📌 Decisions and constraints

- **Repository:** This checkout is authoritative. The separate prototype named in `Encore-Handoff.md` is read-only recovery material. Review files before copying them; never transfer its `.git`, dependencies, build output, caches or secrets. Keep API-only DJ and provider modules inside `api/`; only contracts shared with the UI live in `shared/`.
- **Registration and music data:** Every user, including invited guests, signs in with Spotify before using Encore. The server creates an Encore account linked to the verified Spotify identity. Keep sessions separate from provider tokens. Check current provider terms and access limits before implementation. Do not assume OAuth consent permits model ingestion, taste profiling or shared playback. Test a separate MusicBrainz/ListenBrainz connection as a possible recent-data path for AI. Confirm an active account and permitted use before presenting it as live. Spotify's approved-user limit may constrain public reviewer access and must be reported honestly.
- **Model:** Call OpenRouter on the server with a bounded set of eligible candidate IDs and minimal, consented evidence. Keep API keys server-side. Validate returned IDs, evidence, uniqueness, factual links and queue revision. The model cannot grant access or control playback. Use a deterministic fair rotation on invalid output, timeout or unavailable service.
- **Audio:** The recovered prototype uses original browser synthesised loops. Use that catalogue for the sample party while rights for other recordings are unresolved. One browser connected to speakers is the first playback arrangement.
- **Rooms:** The API owns invitations, host permissions, queue state and expiry. A restart currently loses the prototype's in-memory rooms; document this until persistence is implemented.
- **Persistence:** PostgreSQL runs as a separate container, not Amazon RDS. Locally it is a Compose service with a named persistent volume (`postgres-data`). In AWS it will run in ECS with an Amazon EFS persistent volume attached to the task. Both the static UI and Node API are hosted together in ECS Fargate to simplify routing. The volume mechanism, backups and retention are reviewed with the Terraform in Phase 6.
- **Privacy:** Keep private history out of party state by default. Let the listener choose what to share. Do not log tokens, prompts containing personal history or model credentials. Provide disconnect and deletion controls with real account integration.
- **Delivery:** Make the local Docker build the primary run and test path in Phase 1 and 2. Keep one monorepo. Prepare AWS infrastructure and CI/CD in Phase 6. Do not push, deploy or provision resources without Jason's authorisation.

## 🗺️ Phases

Each phase uses `plan/encore/phase-<n>-<name>` and one PR. Start each phase from the merged predecessor. Record its PR, validation and merge date here when completed.

| Phase                                                                                     | State          | Scope                                                                                                                                                                                                                                                                                                                                                                        | Evidence required                                                                                                                                                                                                                                                                                    |
| ----------------------------------------------------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 · [`phase-1-foundation`](complete/encore_phase_1_foundation.md)                         | 🟢 Complete    | Recover reviewed prototype files and configuration; add current README, `AGENTS.md` and architecture decisions. Make Docker the primary local run path. Implement Spotify registration for hosts and guests, real permitted recent data, a server-side OpenRouter insight with checked evidence, and meaningful API, DJ and browser tests. Keep Concerts and Merch as stubs. | Clean install, typecheck, build, Docker image and container smoke test, registered host and guest walkthrough, denied sign-in, two-account isolation, empty and failed provider states, a real connected model run, malformed and timed-out model output, baseline comparison and known limitations. |
| 2 · [`phase-2-db-auth-persistence`](complete/encore_phase_2_db_auth_persistence.md)       | 🟢 Complete    | PostgreSQL persistence foundation using Knex ORM; versioned reversible migrations framework; persistent accounts, sessions and listening connections; data-access repository layer; zero-credential Evaluator Demo Mode.                                                                                                                                                     | Migrations running cleanly on empty and existing DB with rollback, session persistence across server restart, token at-rest protection, reviewer demo mode, passing unit and integration tests.                                                                                                      |
| 3 · [`phase-3-room-queue-persistence`](complete/encore_phase_3_room_queue_persistence.md) | 🟢 Complete    | Schema migrations for rooms, memberships, invitations and queue entries; persistent room service; host authority recovery on reload/reconnect; invitation creation, expiry, revocation and regeneration; race-safe atomic queue mutations and revision conflict handling.                                                                                                    | Reversible room migrations, host reload recovery tests, invitation revocation tests, concurrent duplicate request tests, stale revision conflict tests.                                                                                                                                              |
| 4 · [`phase-4-profile-and-djs`](encore_phase_4_profile_and_djs.md)                        | 🔵 Not Started | User musical profile (taste fingerprint, genre affinities); custom DJs with personality prompts (influencing song selection, tone and presentation); hard constraint of maximum 3 DJs per user enforced in database schema and API validation; DJ creation and management UI.                                                                                                | Schema migration for profiles and custom DJs, max 3 DJs constraint unit tests, personality prompt tests, profile and DJ management UI.                                                                                                                                                               |
| 5 · [`phase-5-conversational-dj`](encore_phase_5_conversational_dj.md)                    | 🔵 Not Started | Live interactive conversational AI DJ; natural language music suggestions and adaptation; unexpected connection discovery (cover-song/cross-genre reasoning); in-room chat drawer UI and action cards.                                                                                                                                                                       | Conversational DJ chat with action cards, unexpected connection tests (Kelly Clarkson ↔ A Day to Remember), prompt guardrail tests, interactive browser e2e tests.                                                                                                                                   |
| 6 · [`phase-6-aws-terraform`](encore_phase_6_aws_terraform.md)                            | 🔵 Not Started | AWS infrastructure-as-code via Terraform in `infra/`; multi-AZ VPC, ECR repository, Amazon ECS Fargate cluster and task definitions hosting the unified application container (serving both static UI and Node API on port 3000), Application Load Balancer, Amazon EFS persistent volume for PostgreSQL container, IAM least privilege and AWS Secrets Manager.             | Terraform syntax and validation clean (`terraform validate`), security group isolation verified, EFS volume definition for Postgres, ECS Fargate unified UI/API task & ALB definition, least-privilege IAM policies and Secrets Manager wiring.                                                      |
| 7 · [`phase-7-submission`](encore_phase_7_submission.md)                                  | 🔵 Not Started | Monotonic latency instrumentation (`performance.now()`) measuring slowest API call; benchmarking script and documented response times in `README.md`; 1/5/20-day roadmap and architecture diagram in `README.md`; demo video/screenshots, clean verification, and final repository submission packaging.                                                                     | Measured slowest API response with data in README, 1/5/20-day roadmap in README, architecture diagram in README, demo assets, and clean verification suite (`check` + `e2e`).                                                                                                                        |

## Proposed extension

[Phase 8 · Listening insights and AI evaluation](encore_phase_8_listening_insights.md) proposes private listening insights, verified explanations and a comparison with simpler recommendation methods. Implementation approval is pending. The proposal leaves the phase order and submission scope above unchanged.

## 🌱 Git base and publication

Jason approved the one-time local bootstrap exception on 18 December 2026. Commit `2fa5a2c` establishes `main` with only the starter README, documentation index and ignore file. Phase 1 is based on that commit. The GitHub repository had no branches when checked. Do not publish the bootstrap or phase branch without separate authorisation.

## ⚠️ Deviations

None recorded before 18 December 2026.

### PostgreSQL container persistence

- Date: 2026-12-18 13:53 Australia/Sydney
- Recorded by: OpenCode agent
- Deviation: Persistence backend confirmed as PostgreSQL in a separate container rather than Amazon RDS. The local Compose environment adds a PostgreSQL service with a persistent named volume; the planned AWS deployment will attach a persistent volume to the ECS task instead of using RDS.
- Reason: Jason Williams chose PostgreSQL in a container with a persistent volume in ECS.
- Impact: Phase 1 local Docker environment and Compose configuration; Phase 2 persistence; Phase 4 AWS infrastructure and delivery.
- Remedy: No schema or application persistence changes in this step; ORM, migrations and API persistence remain phase 2 work. The ECS persistent-volume mechanism, backups and retention are to be reviewed in phase 4.
- Requires re-approval: yes
- Re-approved by: Jason Williams
- Re-approved date: 2026-12-18 13:53 Australia/Sydney

### Removal of the Spotify model-ingestion restriction

- Date: 2026-12-18 16:22 Australia/Sydney
- Recorded by: Oz agent (Warp)
- Deviation: Removed the `AGENTS.md` sentence “Do not send Spotify content to a model unless a fresh terms review explicitly establishes permission.” The root agent instructions no longer exclude Spotify content from model use.
- Reason: Jason Williams directed the removal in conversation on 18 December 2026. A fresh terms review presented before the direction confirmed that the Spotify Developer Policy (updated 8 December 2026, effective 7 January 2027) still prohibits ingesting Spotify Content into machine learning or AI models (clause III.14) and analysing it to build user profiles or derived metrics (clause III.13), that licences terminate automatically and without notice on breach, and that every Encore sign-in depends on continued Spotify API access.
- Impact: `AGENTS.md` ownership boundaries. Downstream documents still record the display-only invariant and now diverge: the parent plan constraint “Do not assume OAuth consent permits model ingestion, taste profiling or shared playback”, the Phase 2 plan invariant “Spotify listening data remains strictly display-only”, the Phase 4 plan invariant, the README data-boundaries section, and the `spotify` entry in `providerPolicy` (`display_only`, `aiEligible: false`) in `api/src/providers/index.ts`.
- Remedy: No code changes in this step. Before any Spotify-to-model feature is implemented, the divergences above must be reconciled by an explicit scope change, and owner responsibility for compliance with the Spotify Developer Terms is recorded here.
- Requires re-approval: yes
- Re-approved by: Jason Williams
- Re-approved date: 2026-12-18 16:22 Australia/Sydney

### Real-song DJ proposals and Spotify playback engine

- Date: 2026-12-19 09:40 Australia/Sydney
- Recorded by: Oz agent (Warp)
- Deviation: Jason Williams directed that the DJ propose real songs rather than the fictional synth catalogue, with Spotify as the playback engine. This alters the Phase 1 Audio decision (original synthesised loops as the catalogue while rights for other recordings are unresolved) and expands Phase 4 scope; the Phase 4 plan is re-scoped accordingly and remains preparation-only.
- Reason: Owner product direction in conversation on 19 December 2026.
- Policy findings presented before recording: Spotify Developer Policy III.3 (prohibited AI agents/assistants — ambiguity for AI-controlled playback, mitigated by user-confirmed queuing), III.7 (no segueing/mixing of Spotify Content), III.13–III.14 (no analysis/profiling and no ingestion of Spotify Content into AI models), IV.1 (streaming only for Premium subscribers), Development Mode allowlist cap (approximately 25 users), and automatic licence termination on breach — which would also disable Spotify sign-in, the sole account path. Compliant design recorded in the Phase 4 plan: the model proposes from its own knowledge plus ListenBrainz/MusicBrainz CC0 evidence only; proposals are resolved server-side via Spotify Search; resolved metadata is displayed with attribution and never fed to the model; playback is sequential and user-confirmed; Premium allowlist gating with Audio Preview Clip or labelled sample fallbacks for other guests.
- Impact: Parent-plan Audio decision; `api/src/providers` catalogue and policy boundaries; DJ validation pipeline; UI player; Phase 4 plan; Phase 2 MU6 `track_plays` consumption for genre continuity.
- Remedy: Phase 4 plan re-scoped (unapproved preparation); implementation gated on explicit Phase 4 approval, the Phase 2–3 sequence or an owner-directed resequence recorded as a further deviation, and resolution of the open fictional-catalogue decision. The fictional-catalogue decision was subsequently superseded by the "Phase 5 real-playback MU0 group, complete synth removal and chat persistence" deviation below.
- Requires re-approval: yes
- Re-approved by: Jason Williams
- Re-approved date: 2026-12-20 11:06 Australia/Sydney

### WebSocket party chat with DJ mention addressing

- Date: 2026-12-19 09:40 Australia/Sydney
- Recorded by: Oz agent (Warp)
- Deviation: Jason Williams directed that Phase 5 deliver a WebSockets chat panel in which a user chats with their DJ, invited party members share the same chat box with the DJ and the other listeners, the DJ replies only when addressed directly as `@<dj name>`, and the DJ automatically assumes messages are for it only while the chat room holds just the owner and the DJ — mention-only once more than two people are in the chat room. This expands the parent-plan Phase 5 scope (“in-room chat drawer UI and action cards”) with a WebSocket transport, party-wide human-to-human chat and presence-driven addressing rules.
- Reason: Owner product direction in conversation on 19 December 2026.
- Impact: Parent-plan Phase 5 scope and evidence rows; the Phase 5 plan is re-scoped (unapproved preparation, now five merge units with its own deviation entry); Phase 3 rooms/memberships and Phase 4 DJ names become Phase 5 dependencies; introduces the first WebSocket surface in `api`; playback and queue surfaces remain polling-based.
- Remedy: Phase 5 plan re-scoped in `encore_phase_5_conversational_dj.md`; implementation gated on explicit Phase 5 approval and on the open decisions recorded there (chat persistence, addressable DJs, catalogue fallback).
- Requires re-approval: yes
- Re-approved by: Pending
- Re-approved date: Pending

### Phase 5 real-playback MU0 group, complete synth removal and chat persistence

- Date: 2026-12-20 10:58 Australia/Sydney
- Recorded by: Oz agent (Warp)
- Deviation: The Phase 5 plan is amended to host the real-playback obligations deferred from Phase 4 as a leading MU0 group — MU0a real-track room contract and synth removal, MU0b player token exchange and Web Playback SDK device lifecycle (absorbing issue #120), MU0c real-track room experience UI (absorbing issue #139) — executing before the conversational chat merge units, with a new MU1b for persisted party chat. The synth tier and fictional catalogue are removed completely, superseding item 2 of the Phase 4 "Forward obligations disposition" deviation recorded on PR #134 (full multi-track Web Audio synthesis, previously deferred to Phase 5) and the Phase 4 resolution retaining the catalogue as an offline/development fallback. The Phase 5 open decisions recorded above are resolved: party chat is persisted, and invited guests interact with the room's active DJ.
- Reason: Jason Williams directed real music as the product priority, complete removal of the synth tier, chat persistence, and guest interaction with the DJ in conversation on 20 December 2026.
- Impact: The Phase 5 scope and evidence rows in the table above now understate the phase (nine merge units including the real-playback engine); Evaluator Demo Mode loses playable audio and must be honestly labelled; the Phase 1 Audio decision's sample-party catalogue ceases to exist as playable content; the merge of PR #134 becomes a Phase 5 dependency.
- Remedy: Phase 5 plan re-scoped in `encore_phase_5_conversational_dj.md`; implementation gated on explicit Phase 5 approval. The "Real-song DJ proposals and Spotify playback engine" deviation above was re-approved by the owner in the same operator session.
- Requires re-approval: yes
- Re-approved by: Jason Williams
- Re-approved date: 2026-12-20 11:06 Australia/Sydney

## 🧾 Completion record

### Phase 1: `phase-1-foundation`

- **Completed:** 2026-12-18 15:15 Australia/Sydney
- **Approver:** Jason Williams
- **Validation:** Clean install (`npm ci`), `npm run check` (Prettier format check, `tsc --noEmit`, 44 Node tests passing, Next.js static build), `npm run test:e2e` (two-context browser journey with mocked providers), and Docker Compose smoke checks (`encore` and `postgres` healthy).
- **Remediations:** `zod` upgraded to 4.6.7 (0 vulnerabilities), `USER node` added to Dockerfile, `Encore-Handoff.md` gitignored, username validation centralised via `usernameSchema`, expired sessions swept from memory, test utilities deduplicated in `test-utils.ts`.
- **Status:** 🟢 Complete

### Phase 2: `phase-2-db-auth-persistence`

- **Completed:** 2026-12-19 Australia/Sydney
- **Approver:** Jason Williams
- **Validation:** Clean install (`npm ci`), `npm run check` (Prettier format check, `tsc --noEmit`, 55 Node tests passing, Next.js static build), `npm run test:e2e` (two-context browser journey with mocked providers and evaluator demo mode), Knex reversible migrations with rollback against Compose PostgreSQL (`0001_auth_sessions.ts`), session persistence across server restart, SHA-256 session key hashing, AES-256-GCM token at-rest encryption, atomic account upserts, and zero-credential Evaluator Demo Mode (`POST /api/auth/demo`).
- **Remediations & Deviations:** Evaluator Demo Mode implemented to bypass Spotify allowlist restrictions; PR #6 merged on owner direction with deferred follow-up items tracked as GitHub issues #7–#18 (critical encryption-key provisioning tracked in issue #7).
- **Status:** 🟢 Complete
