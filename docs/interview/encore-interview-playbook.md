# 🎵 Encore interview playbook

**The agentic development process, architecture, defended design decisions, trade-offs and the AWS solution behind the MySubscriptions take-home.**

Created: 2026-12-19 Australia/Sydney
Linked to: Phase 7 ([`encore_phase_7_submission.md`](../ai-planning/encore_phase_7_submission.md))
Grounded in: repository state at `main` (`c35f475`), 19 December 2026

How to use this document: every section doubles as a presentation beat. The
**Talk track** note in each section is the spoken version; the body is the
reference detail for deep-dive questions. Every claim here is verifiable from
artefacts committed to this repository — plans, ADRs, git history, pull-request
reviews and the issue register. Nothing is asserted that cannot be shown.

---

## 1. The 60-second story

> **Talk track:** "Encore is a social music party app with an AI DJ at its
> centre. I built it as a governed multi-agent engineering exercise: I set the
> product direction, the rules and the approvals; AI agents planned, implemented,
> reviewed and verified the work under those rules; and every claim in the
> repository is backed by observed evidence — test runs, probes, review comments
> and an auditable issue register. Four of seven phases are delivered or in
> flight, with 159 commits, 42 pull requests and 71 tracked issues in about
> two days of elapsed work."

The pitch in one paragraph:

- **Product:** a host plays music in the browser, invites friends to a listening
  party, and an AI DJ recommends the next track — grounded in real, consented
  listening data, explained with cited evidence, and falling back to a
  deterministic fair rotation whenever the model fails.
- **Process:** plan-first delivery with recorded human approvals, TDD red-first
  commits, independent adversarial review by a separate agent (author and
  reviewer are never the same agent), cross-model codebase audits, and an issue
  register with severity-classified findings.
- **Platform:** a TypeScript monorepo (`ui`, `api`, `shared`) with PostgreSQL
  persistence, Docker Compose locally, and a designed-but-not-yet-provisioned
  AWS footprint (ECS Fargate, ALB, EFS, Secrets Manager, Terraform) for Phase 6.

---

## 2. Presentation paths

Choose the arc that fits the time available.

**5-minute arc:** §1 story → §3 product and phase status → §4 architecture
diagram → §5.5 the independent-review story (PR #104) → §10 honest limitations.

**20-minute arc:** §1 → §3 → §4 → §5 (process, picking 5.3, 5.5, 5.6, 5.9, 5.10)
→ §6 (pick four decisions: D1, D2, D3, D5) → §7 AWS solution → §8 rubric
mapping → §10 limitations → §11 verification index.

**Deep-dive arc (technical interview):** §4 in full → §6 in full → §7 in full →
§9 rapid-fire defences, with the repository open beside the conversation to show
plans, diffs, review comments and probe evidence live.

---

## 3. Product: what Encore is

Encore is a social music app built around an AI DJ. A host plays music in one
browser and invites registered guests to request songs. The signature experience
is a recommendation grounded in real, authorised listening data, with an
explanation that names the evidence behind the choice. Concerts and Merch stay
visible as `coming_soon` stubs — deliberate scope discipline, not an oversight.

### Phase status (honest, as at 19 December 2026)

| Phase                        | Scope                                                                                                                                                                                         | Status                                                                                               |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 1 · Foundation               | Recovery, Docker-first local path, Spotify registration, sample party, display-only Spotify recent plays, ListenBrainz evidence, OpenRouter DJ with validation and fallback                   | 🟢 Complete (18 Dec, PR evidence in plan)                                                            |
| 2 · DB, auth & persistence   | PostgreSQL + Knex, reversible migrations, persistent accounts/sessions, token encryption, session hashing, Evaluator Demo Mode                                                                | 🟢 Complete (19 Dec)                                                                                 |
| 3 · Room & queue persistence | Rooms, memberships, invitations, race-safe queue mutations, revision conflicts, host reload recovery                                                                                          | 🟢 Complete (archived plan)                                                                          |
| 4 · Profiles & custom DJs    | Taste fingerprints, custom DJs (max 3, DB-enforced), liked-song sync, DJ telemetry, track muting, real-song proposals, Spotify Search resolution + Web Playback, announcements, management UI | 🟡 In progress — MU1/MU2/MU2b/MU3 merged (PRs #97, #104, #110, #112); MU4 in flight; MU5–MU6 planned |
| 5 · Conversational DJ        | WebSocket party chat, `@dj` mention addressing, unexpected connection discovery, chat drawer UI                                                                                               | 🔵 Planned, re-scoped, pending approval                                                              |
| 6 · AWS & Terraform          | VPC, ECS Fargate, ALB, EFS-backed PostgreSQL, ECR, least-privilege IAM, Secrets Manager                                                                                                       | 🔵 Designed, pending approval — nothing provisioned                                                  |
| 7 · Submission               | Latency measurement, 1/5/20-day roadmap, README architecture and AI brief, demo assets                                                                                                        | 🔵 Planned, pending approval                                                                         |

> **Talk track:** "The status table is deliberately unflattering where it needs
> to be. Phases 5–7 are designs, not claims. That honesty is a feature of the
> process: the rules prohibit reporting anything as done that was not observed."

The requirements record in each plan traces scope back to explicit owner
direction with dates — for example, the Phase 4 re-scope to real-song proposals
and Spotify playback, and the MU2b extension (liked songs, curation telemetry,
track muting), both recorded as deviations with approver and timestamp before
implementation began.

---

## 4. Architecture

### 4.1 Repository shape

A single npm-workspaces monorepo with hard ownership boundaries:

```
ui/      Next.js static export — React views, Web Audio player, invite/guest
         flow, consent UI, recommendation display. Never holds provider or
         model secrets.
api/     Node HTTP service — Spotify PKCE auth, MetaBrainz OAuth, rooms,
         memberships, invitations, queue revisions, provider policy, DJ
         pipeline, Knex repositories. The authoritative surface.
shared/  Zod schemas, types and centralised domain constants consumed by both
         apps (MAX_DJ_REASON_LENGTH = 500, MAX_HTTP_BODY_BYTES = 4096,
         MAX_CUSTOM_DJS_PER_ACCOUNT = 3, PARTY_TTL_MS, room and provider caps,
         provider and model timeouts). No scattered magic numbers.
tests/   Playwright browser journeys — host and guest in separate contexts,
         external providers mocked.
infra/   Phase 6 Terraform (planned); local run path is Docker Compose.
```

### 4.2 Logical architecture (current)

```
 Host browser            Guest browser
      │  session cookie       │
      ▼                       ▼
 ┌────────────────────────────────────────────────┐
 │ api/ — authoritative Node HTTP service         │
 │   http.ts adapter → api.ts routes              │
 │   auth: Spotify PKCE · MetaBrainz OAuth        │
 │   rooms · invitations · queue (revision-checked)│
 │   providers/: display / AI-eligible / playable  │
 │               policy boundary                  │
 │   dj/: genre-continuity + persona prompts →    │
 │        OpenRouter call → output validation →   │
 │        deterministic fair-rotation fallback     │
 │   repositories/: Knex, parameterised, account-  │
 │        scoped; in-memory parity for tests       │
 └──────┬──────────────────────────────┬──────────┘
        ▼                              ▼
  PostgreSQL (migrations          External providers
  0001–0005, reversible)          Spotify     — display + playback (MU4, in flight)
        ▲                         MetaBrainz  — ListenBrainz CC0 evidence
        │                         OpenRouter  — model inference (server-side)
 ┌──────┴─────────────────────────────────────────┐
 │ shared/ Zod contracts — one source of truth     │
 │ for validation at both the UI and API boundary  │
 └─────────────────────────────────────────────────┘
```

### 4.3 The provider policy boundary

`api/src/providers/index.ts` carries an explicit `providerPolicy` object that
classifies every data source by `display_only`, `aiEligible` and `playable`.
This is the architectural enforcement point for the data-boundary rules in §6
D2: Spotify data is display-only and never AI-eligible; ListenBrainz data is
AI-eligible; the first-party sample catalogue is playable. The policy is data,
not prose — it is asserted in tests and consumed by the API.

### 4.4 The DJ pipeline (the signature mechanism)

1. **Bound the input.** The model receives the DJ brief (a genre-continuity
   baseline prompt layered under any custom persona instructions), current-track
   metadata, the user's genre history, filtered party requests, bounded candidate
   track IDs where applicable, and minimal consented evidence (ListenBrainz CC0
   listens the user explicitly shared, plus first-party play-history genre
   labels). API keys stay server-side.
2. **Call OpenRouter** with a timeout (`OPENROUTER_TIMEOUT_MS = 15000`).
3. **Validate the output** against a strict proposal schema: a real-song proposal
   (title and artist, or a candidate track ID), between 1 and 10 evidence IDs
   cited from the supplied evidence set (unknown or duplicated citations are
   rejected), and a reason within `MAX_DJ_REASON_LENGTH`. Queue-revision
   staleness is rejected.
4. **Fall back deterministically.** On invalid output, timeout, provider failure
   or missing consent, a fair rotation selects the next track — with active
   muted tracks excluded from both the model path and the fallback (MU2b), and
   an unrecognised DJ defaulting to a standard preset.
5. **Label the result.** A sample/fallback result is visibly distinguished from
   a connected model result. A deterministic playlist can never masquerade as an
   AI recommendation.

With no consented evidence at all, the pipeline skips model inference entirely
and serves fair rotation — the model is never asked to guess. Real-song
proposals (MU3, merged in PR #112) are resolved to playable Spotify tracks
server-side in MU4 (in flight); resolved metadata is displayed with attribution
and never fed back to the model.

### 4.5 Persistence and security invariants

State evolved from in-memory prototype to PostgreSQL through five reversible
Knex migrations, each with rollback tests in isolated schemas:

- `0001_auth_sessions` — accounts, sessions (SHA-256 hashed session keys), provider connections (AES-256-GCM encrypted tokens at rest).
- `0002_listening_history` — `track_plays`: first-party play history with genre labels, the profile and continuity source.
- `0003_rooms_invitations_queue` — rooms, memberships, invitations, revision-checked queue entries.
- `0004_user_profiles_and_custom_djs` — taste fingerprints and custom DJs, with a database trigger enforcing a maximum of 3 DJs per account, verified under concurrent race conditions.
- `0005_liked_songs_telemetry_and_muted_tracks` — liked-song sync (display/seed only), DJ curation telemetry (`recommended` / `accepted` / `skipped`) and muted tracks.

The security invariants (recorded in `AGENTS.md` and enforced at review time):
authenticated encryption for tokens at rest; one-way digests for session keys;
all database access through Knex parameterised queries; atomic mutations
(`onConflict(...).merge()`, database triggers) instead of select-then-write;
isolated test state per run.

---

## 5. The agentic development process

This is the part of the project that generalises beyond Encore: a repeatable
playbook for running real engineering delivery through AI agents without losing
trust, traceability or correctness.

### 5.1 Operating model

- **Owner (human):** product direction, plan approvals, deviation acceptance,
  risk ownership, merge authorisation. Every approval carries a name and a
  timestamp in the plan document.
- **Author agents:** implement merge units on phase branches, red-first, within
  the phase boundary.
- **Independent reviewer agent:** never the author. Reviews from a detached
  worktree pinned to the exact head SHA, reads the raw diff, re-runs the suites,
  demonstrates the red commit fails for the right reason, runs adversarial
  probes, files findings as issues and posts the verdict to the PR before
  summarising anywhere else.
- **Cross-model auditors:** separate models sweep the whole codebase for
  security, duplication and consistency findings; a second model reconciles the
  first report against the tree, re-verifying every claim and marking anything
  unrun as UNKNOWN.
- **Coordination substrate:** GitHub itself — branches, PRs, review comments,
  issues, and (from 19 December 2026) GitHub Discussions for durable
  cross-session remediation coordination — plus plan documents in
  `docs/ai-planning/`. No agent-local state; everything a reviewer or a
  resuming session needs is in the repository.

### 5.2 The rules stack

Two layers govern every agent session:

1. **Engineering rules** (personal, applied to every repository): planning and
   phase structure, development process and branch discipline, commit discipline
   (conventional commits, factual bullets, `[tdd-red]` markers), TDD, security
   by default, CI gates, code review obligations, centralised business logic,
   codebase alignment, migrations, periodic hygiene, factual-and-transparent
   response standards, and an explicit rule-conflict escalation process.
2. **Project rules** (`AGENTS.md`): Encore-specific ownership boundaries,
   security and data-protection invariants, the mandatory review procedure,
   shared-database discipline, issue-register discipline, plan-governance checks
   and local-build policy (Docker-only app runs).

The key property: **rules are enforced at review time, not trusted at authoring
time.** A reviewer must block plan-governance breaches, missing security tests,
undocumented scope leaks and unverified claims regardless of who (or what)
authored them.

### 5.3 Plan-first delivery

No implementation begins until a plan records an approver and approval date.
Each phase plan decomposes into merge units with acceptance criteria and
required validation; each step carries a status, an implementation action, a
verification action and evidence. `✅ Complete` without traceable evidence is
invalid. Deterministic status logic means a phase cannot claim completion while
any gate is open.

Scope changes go through a **deviation record**: date, recorder, deviation,
reason, impact, remedy, and re-approval fields. Three worked examples in
`docs/ai-planning/encore.md`:

- _PostgreSQL container persistence_ — owner chose Postgres-in-a-container over
  RDS/DynamoDB; recorded as a deviation with re-approval, then captured as
  ADR 0001.
- _Removal of the Spotify model-ingestion restriction_ — the owner directed
  removing a sentence from `AGENTS.md`; the agent presented a fresh Spotify
  terms review first (clauses III.13/III.14, automatic licence termination),
  and the deviation entry preserves the policy findings, the downstream
  divergences and explicit owner responsibility for compliance.
- _Real-song DJ proposals and Spotify playback_ — owner product direction
  recorded together with the full policy analysis (III.3, III.7, IV.1,
  Development Mode caps) and the compliant design that followed from it.

> **Talk track:** "The deviation log is the honest history of the project. When
> the human and the agent disagreed — or when the human overrode a safety rule —
> the record shows what was known, who decided, and what was owed downstream."

### 5.4 TDD red-first

Behaviour and security tests are written first and committed with a `[tdd-red]`
marker; the red commit must be followed by green in the same session. Git
history is full of these pairs — including the merged MU3 sequence (`[tdd-red]`
tests for real-song proposals, then the feature commit). At review time the
reviewer **re-demonstrates the red**: the new tests are run at the red commit
and must fail for the right reason (assertion failures for unwired routes,
module-not-found for absent repositories). Tests that were not red-first are run
retroactively against the pre-implementation tree, and the missing discipline is
itself a finding.

Security tests follow a fixed triad: positive authorisation, negative
authorisation, and scope-leak (results contain only the requesting principal's
data). A missing leg blocks the merge — see the PR #104 story below.

### 5.5 Independent adversarial review — worked example (PR #104)

The clearest demonstration that the process bites. PR #104 delivered the profile
and DJ-management API (Phase 4 MU2). The reviewer agent (not the author):

1. Pinned a detached worktree to the exact head SHA and read the full raw diff.
2. Re-demonstrated the red commit: both new test files failed for the right
   reasons at the red SHA.
3. Ran the full suites at head: `npm run check` (98 tests) and Playwright e2e —
   observed, not quoted from the PR body.
4. Ran **adversarial probes** (throwaway tests, reverted afterwards):
   - _PROBE-DJ-RACE:_ five rounds of two concurrent requests racing for the
     third DJ slot — zero cap breaches; the database trigger rejected the losers
     with a check violation, proving the concurrency design under real races.
   - _PROBE-DUPNAME:_ duplicate-name create/rename threw unique violations in
     the Knex repository but passed silently in the in-memory repository — a
     parity divergence — and the HTTP layer mapped the unmapped throw to a
     generic 500 instead of a 409.
5. Filed severity-classified issues: #107 (HIGH — missing scope-leak test on
   `GET /api/djs`), #108 (HIGH — duplicate-name 500 plus in-memory/Knex parity
   divergence), #109 (minor — magic-number cap literals).
6. Posted the verdict to the PR: **NOT FIT TO MERGE** until the blocking
   findings were remediated.

The author remediated: 409 Conflict duplicate-name handling, in-memory parity,
the scope-leak test, and centralisation of `MAX_CUSTOM_DJS_PER_ACCOUNT` in
`shared`. The plan's merge evidence for MU2 records exactly those items with the
merge commit (`2fe0b31`). The loop closed: probe → issue → remediation →
verified merge evidence.

> **Talk track:** "The reviewer agent blocked my own in-flight PR with empirical
> probes, and the merge evidence shows the fixes landed before the merge. That
> is the process working as designed — no agent grades its own homework."

### 5.6 Cross-model triangulation

Early in the project, two whole-codebase audits were run by different models:

- A first sweep produced security findings (a live `zod` memory-exhaustion
  advisory on the pinned version, CSRF analysis on mutating routes, plaintext
  in-memory tokens at the phase-1 stage, missing inference rate limits, absent
  CSP), duplication findings (repeated test helpers and fixtures, a half-used
  policy object) and maintainability findings (the 713-line `page.tsx`).
- A second model **reconciled** the first report against the working tree,
  listing the checks it actually ran (typecheck, tests, format, build, audit),
  re-verifying every finding, and explicitly marking the e2e suite as UNKNOWN
  because its run was cancelled — refusing to inherit unverified claims.

Remediations from the sweeps are recorded in the Phase 1 completion evidence:
`zod` upgraded to 4.6.7 (0 vulnerabilities), non-root `USER node` in the
Dockerfile, username validation centralised, test utilities deduplicated, the
private handoff gitignored. The maintainability finding on `page.tsx` remains
open debt and is listed honestly in §10.

### 5.7 Empirical verification culture

The governing rule: **never report a command as passing unless it actually ran,
in the current session, and its output was observed.** Consequences:

- Suite claims in PR bodies or plan evidence never substitute for an observed
  run at review time.
- Transient failures are root-caused before any rerun; a green rerun never
  silently replaces a red run; corrections are posted publicly when a prior
  attribution proves wrong.
- Shared-infrastructure hazards (one Postgres serving every worktree) are
  handled with scratch databases and recorded divergences, not superstition.
- Local app deployment runs only through Docker, built from a clean tree pinned
  to an exact commit, so no session's uncommitted work can ride along.

### 5.8 The issue register

71 issues were opened over the project's life; 27 remain open at the time of
writing (hygiene items, forward obligations and tracked gaps). Register
discipline:

- Before filing, search for an issue that already covers the class; extend it
  rather than duplicating.
- Every finding issue states its source (PR and head commit), severity and exact
  `file:line` evidence.
- Forward-obligation issues escalate to blocking on the PR whose arrival makes
  them due.
- A merged PR whose `Closes #N` overclaims gets the issue reopened with the
  residual scope recorded.

Phase 2 shows the pragmatic side: PR #6 merged early on owner direction with the
deferred follow-ups tracked as issues #7–#18 — deviation handled in the open,
not hidden.

### 5.9 Factual transparency as a first-class rule

Agents must classify every claim: **verified** (read or observed this session),
**inferred** (reasoned from evidence), **assumed** (needs confirmation),
**unknown** (no visibility). Prohibited patterns include asserting tests pass
without running them, describing unread code, and softening "I don't know" into
a confident guess. Schema, migration, control-flow, coverage and plan-conformance
claims demand direct observation.

This is why the README's limitations section reads like an audit rather than
marketing, and why the status table in §3 distinguishes sharply between built,
in flight, and designed.

### 5.10 What stayed human

The division of labour is the interview's core message:

- **Human:** taste and product direction (real songs, Spotify playback, party
  chat semantics, muting), plan approvals, deviation acceptance, risk ownership
  (Spotify policy exposure), merge authorisation.
- **Agents:** decomposition into merge units, implementation, test authorship,
  independent review, probing, register upkeep, documentation, deployment
  operations — all inside the rules, all leaving artefacts.
- **Neither:** an agent never merges its own PR, never reviews its own work, and
  never marks its own phase complete without evidence a reviewer can check.

By the numbers (verified against GitHub on 19 December 2026): **159 commits on
`main`, 42 pull requests, 71 issues (27 open), 5 reversible migrations, 7
planned phases (3 complete, 1 in progress), 100+ automated tests plus a
two-context Playwright suite, and a GitHub Actions CI pipeline running format,
lint, typecheck, duplication scan, tests, build and e2e on every push.**

---

## 6. Design decisions and trade-offs — the defence brief

Each decision: what was chosen, why, what it costs, and the evolution path.

### D1 · Evidence-grounded AI with deterministic fallback

**Decision:** the model must propose within a strict schema — a real song or a
bounded candidate track ID — citing evidence IDs from the supplied set; anything
invalid falls back to a fair rotation, clearly labelled.

**Why:** an unvalidated LLM recommendation is a hallucination delivery pipe.
Citation checking makes grounding a _mechanical_ property, not a prompting hope,
and the fallback makes the product useful even when the model, the network or
consent fails.

**Trade-offs:** creativity is bounded by the evidence and candidate set; the
validation layer is extra code; users on fallback see less personalisation
(honestly labelled).

**Evolution:** real-song proposals with genre continuity are merged (MU3,
PR #112); Spotify Search resolution and Web Playback (MU4) are in flight; the
conversational DJ (Phase 5) adds the same citation discipline to chat.

> **30-second defence:** "The DJ can't say anything factual without pointing at
> evidence that exists in the request we sent it. If it can't, we don't show its
> answer — we fall back to a fair rotation and label it. Graceful degradation is
> built into the contract, not bolted on."

### D2 · Data boundaries as architecture (the Spotify compliance design)

**Decision:** Spotify data is display-only and never model input; AI evidence
comes from ListenBrainz/MusicBrainz CC0 data (explicit consent toggle) and
first-party play history; Spotify Search resolves model proposals server-side,
and resolved metadata is displayed with attribution but never fed back to the
model; playback is sequential and user-confirmed; no segueing or mixing.

**Why:** the Spotify Developer Policy (updated December 2026) prohibits ingesting
Spotify Content into AI/ML models (III.14), analysing it to build profiles
(III.13), segueing or mixing it (III.7), and is ambiguous about AI agents
controlling playback (III.3); streaming requires Premium (IV.1). Breach
terminates licences automatically — and Spotify sign-in is Encore's sole account
path, so a breach would disable the entire product. Compliance is therefore not
a legal afterthought; it is the load-bearing wall of the data architecture.

**Trade-offs:** cold start depends on a second OAuth connection (MetaBrainz);
the evidence pool is smaller than "everything Spotify knows"; Development Mode
caps the app at roughly 25 allowlisted users, so public reviewers may need the
labelled sample path or Evaluator Demo Mode.

**Evolution:** MU2b added liked-song sync (`user-library-read`) strictly as
display/seed data under the same boundary; first-party telemetry
(recommended/accepted/skipped) grows the lawful evidence pool over time.

> **30-second defence:** "I treat the provider's terms as a design constraint.
> The model sees only CC0-licensed and first-party data; Spotify is used for
> identity, display and playback, resolved server-side, with user-confirmed
> queuing. The policy research is recorded in the plan deviations, and the
> residual risk is explicitly owned by me as the product owner."

### D3 · PostgreSQL in a container instead of RDS or DynamoDB (ADR 0001)

**Decision:** PostgreSQL runs as a container — locally in Compose with a named
volume, in AWS on ECS Fargate with an EFS persistent volume. Not RDS, not
DynamoDB (which the earlier handoff had proposed).

**Why:** one engine and one SQL dialect from laptop to cloud; relational data
(rooms, memberships, queues with revision checks, profiles with hard caps) fits
SQL naturally; Knex migrations give reversible, tested schema evolution; cost
stays near zero for a take-home.

**Trade-offs (recorded in the ADR):** EFS General Purpose IOPS is fine at
demo scale but not at write scale; a single persistent volume constrains task
scaling and availability; backups, retention and recovery are our
responsibility, not a managed console's.

**Evolution:** provisioned EFS throughput if write load grows; a straight
migration path to RDS/Aurora (same engine, dump/restore or logical
replication) the moment availability or scale demands it. The repository layer
means the application code does not change.

> **30-second defence:** "It was an explicit, recorded owner decision with an
> ADR. The trade-offs — EFS IOPS, single-volume scaling, self-managed backups —
> are written down in the ADR's consequences, and the Knex repository layer
> keeps a managed-database migration cheap. Right-sized for demo scale, honest
> about the ceiling."

### D4 · One unified UI+API container on Fargate

**Decision:** the Next.js static export and the Node API ship as a single
container serving port 3000, rather than separate services.

**Why:** the API already serves the static build; one task definition, one
healthcheck (`/api/health`), one deploy, no CORS, no cross-service routing —
fewer moving parts for a single-developer product.

**Trade-offs:** UI and API scale together (can't scale static serving
independently); no CDN edge caching yet; deploys move both tiers.

**Evolution:** lift the static export to S3 + CloudFront when traffic justifies
it; the split is packaging-only because the UI is already a static build talking
to a versioned API contract in `shared/`.

### D5 · ECS Fargate over Lambda, EC2 or Kubernetes

**Why Fargate:** Encore is a long-lived Node service with WebSockets arriving in
Phase 5 — a poor fit for Lambda's execution model and cold starts; Fargate
removes EC2 fleet management while keeping container semantics identical to the
local Compose environment; Kubernetes would be operational overkill for one app
and one database.

**Trade-offs:** less granular scaling than Lambda; per-task cost floor higher
than a tiny EC2 instance; Fargate + EFS has platform-specific performance
characteristics (see D3).

**Evolution:** Fargate auto-scaling on ALB request counts; blue/green via
codedeploy or additional target groups; service connect if the app splits.

### D6 · Server-side sessions, PKCE, hashed keys, encrypted tokens

**Decision:** Spotify sign-in uses PKCE; sessions are server-side with SHA-256
hashed keys in the database; provider tokens are encrypted at rest with
AES-256-GCM under an application key; sessions are separate from provider
tokens.

**Why:** a database breach must not yield usable cookies or provider tokens.
Hashed session keys make stolen rows inert; authenticated encryption makes
tokens recoverable only with the application key (provisioned via Secrets
Manager in the Phase 6 design).

**Trade-offs:** every request does a session lookup (fine at this scale); key
management becomes a hard dependency — a lost `ENCORE_TOKEN_KEY` means
unreadable tokens (an early issue tracked key provisioning as critical).

### D7 · Polling first, WebSockets scoped to chat only

**Decision:** queue and playback surfaces stay polling-based with
revision-checked mutations; Phase 5 introduces the app's first WebSocket surface
strictly for party chat.

**Why:** revision-checked polling is simple, race-safe and adequate at party
scale; confining WebSockets to chat bounds the operational complexity
(reconnection, presence, rate limits) to one surface, with sticky sessions or
pub/sub scale-out explicitly recorded as a later decision rather than silently
ignored.

### D8 · Hard caps enforced in the database, not the handler

**Decision:** the maximum of 3 custom DJs per account is a database trigger with
parent-row locking, in addition to API validation; the app-level check is a
fast path, the database is the authority.

**Why:** handlers race; triggers don't. The reviewer's concurrency probe (five
rounds of racing inserts) observed zero breaches, with the trigger rejecting the
losers — empirical proof, recorded in the PR review.

**Trade-off:** business rules live in two places (schema and API); the error
mapping from constraint violation to HTTP status needs care — the initial
message-substring mapping was flagged in review (#108) and hardened to proper
conflict handling (409) before merge.

### D9 · Shared Zod contracts in a monorepo

**Decision:** one `shared/` package holds the Zod schemas and domain constants
consumed by both UI and API.

**Why:** validation logic exists exactly once (the centralised-business-logic
rule); the UI mirrors the API's contract from the same source; constants like
`MAX_DJ_REASON_LENGTH` cannot drift between tiers. The duplication scan in CI
backs this up mechanically.

### D10 · Lightweight test stack + Evaluator Demo Mode

**Decision:** Node's built-in test runner for unit/integration tests, Playwright
with two browser contexts and mocked providers for e2e, isolated Postgres schemas
per test run, and a zero-credential demo mode (`POST /api/auth/demo`) for
reviewers.

**Why:** fast, dependency-light, and honest about what is mocked. Demo Mode
solves a real evaluation problem — Spotify Development Mode caps allowlisted
users at roughly 25, so graders cannot be guaranteed live OAuth. The demo path
is labelled and separate from the connected path.

**Trade-off:** external providers are mocked in automated tests; the fully live
connected run (MetaBrainz consent → ListenBrainz evidence → grounded model
recommendation in the browser) remains an outstanding verification item, stated
plainly in the README rather than implied to be done.

### D11 · Party telemetry and muting as first-party signal (MU2b)

**Decision:** DJ curation outcomes (`recommended`, `accepted`, `skipped`),
liked-song sync and muted tracks are persisted first-party tables; active mutes
filter both the model path and the fallback rotation.

**Why:** this is the lawful feedback loop — the AI learns from what users did
inside Encore, not from Spotify-derived profiling. Muting gives users immediate,
deterministic control over AI suggestions, which is both a product feature and a
trust mechanism.

**Trade-off:** cold-start users have thin first-party signal; telemetry must
never be mixed with provider-restricted data downstream (an invariant reviewers
check).

### D12 · The governance model itself

**Decision:** heavy process — plans, approvals, deviations, red-first TDD,
independent review, issue register — for a two-day take-home.

**Why:** the process is the point. It demonstrates how AI-assisted engineering
scales without trust decay: every merge has a reviewer that is not the author,
every completion claim has evidence, every scope change has an approver. And it
provably caught real defects: a live `zod` advisory, a duplicate-name 500, an
in-memory/Knex parity divergence, a missing scope-leak test, and magic-number
drift — all fixed before or shortly after merge, all traceable in the register.

**Trade-off:** ceremony costs velocity on trivial changes; mitigation is
proportionality — single-PR phases, batched commits, and owner-directed fast
merges with tracked follow-ups (Phase 2's PR #6) when speed matters more.

---

## 7. The AWS solution (Phase 6 design)

> **Status honesty:** Phase 6 is designed, planned in bounded merge units, and
> pending approval. **No AWS resource has been provisioned.** What follows is
> the design and its defence, which is exactly how it will be built.

### 7.1 Target architecture

```
                          Internet
                             │
                    ACM certificate (TLS)
                             │
                 ┌───────────▼───────────┐
                 │  Application Load     │      Public subnets · 2 AZs
                 │  Balancer  :443       │
                 └───────────┬───────────┘
                             │  :3000 (security-group scoped)
                 ┌───────────▼───────────────────────┐
                 │  ECS Fargate — unified app task   │  Private subnets · 2 AZs
                 │  Next.js static UI + Node API     │
                 │  non-root · read-only rootfs ·    │
                 │  tmpfs /tmp                       │
                 └──────┬───────────────────┬────────┘
                        │ :5432 (SG-scoped) │
                 ┌──────▼──────────────┐  ┌─▼───────────────────┐
                 │ ECS Fargate —       │  │ Secrets Manager +   │
                 │ PostgreSQL task     │  │ KMS (execution-role │
                 │ EFS volume mounted  │  │ grants, least       │
                 │ /var/lib/postgresql │  │ privilege)          │
                 │ /data               │  └─────────────────────┘
                 └─────────────────────┘
   Outbound only via NAT gateway: Spotify API · MetaBrainz · OpenRouter
   Images: private ECR repository with lifecycle policies
```

### 7.2 Component walkthrough

- **VPC (MU1):** multi-AZ, two public and two private subnets, internet gateway,
  NAT gateway, least-privilege security groups — ALB reachable on 443 only; app
  reachable from the ALB on 3000 only; database reachable from the app on 5432
  only; PostgreSQL never internet-exposed.
- **Storage (MU2):** EFS file system with a POSIX access point mounted into the
  PostgreSQL task at `/var/lib/postgresql/data`; data survives task restarts;
  backup and recovery definitions reviewed with the Terraform.
- **Compute and edge (MU3):** private ECR repository with lifecycle policies;
  Fargate task for the unified app container; ALB target group with `/api/health`
  healthcheck and HTTPS listener on ACM.
- **Identity and secrets (MU4):** ECS execution role granted only the Secrets
  Manager reads and KMS decrypts it needs; task role scoped to runtime needs; no
  wildcard actions; `SPOTIFY_*`, `METABRAINZ_*`, `OPENROUTER_*` and
  `POSTGRES_*` live in Secrets Manager with zero plaintext in Terraform code or
  state.
- **Container hardening (carried invariant):** non-root `USER node`, read-only
  root filesystem, tmpfs `/tmp` — the same posture verified locally in the
  Dockerfile.
- **Modules and gates:** Terraform modules `vpc`, `ecs`, `alb`, `efs`, `ecr`,
  `iam`, `secrets` under `infra/`, with `terraform validate`, `tflint` and plan
  inspection as merge-unit gates; an image build-and-push script
  (`scripts/deploy-ecr.sh`) and a deployment guide in `infra/README.md`.

### 7.3 Trade-offs and their defence

- **PostgreSQL on EFS:** General Purpose mode suits development/demo scale;
  provisioned throughput is the documented lever if write load grows. The
  single-volume constraint on scaling and availability is recorded in ADR 0001 —
  this is a known, owned ceiling, not an oversight.
- **No RDS:** an explicit owner decision (ADR 0001) trading managed backups,
  failover and patching for engine parity, cost and simplicity. The migration
  path stays cheap because nothing above the Knex repository layer knows where
  Postgres lives.
- **No multi-region DR, no DNS registration:** out of scope by design for a
  take-home; documented in the plan's non-goals so nobody mistakes silence for
  ignorance.
- **NAT gateway cost:** the standard price of private-subnet egress; a VPC
  endpoint strategy is the evolution if the bill matters.
- **Unified container coupling:** see D4 — the split to S3 + CloudFront is
  packaging-only when needed.

### 7.4 The 1/5/20-day AWS evolution (feeds the Phase 7 roadmap)

- **1 day:** CI/CD extension — GitHub Actions (already running the full check
  and e2e suite on every push with a PostgreSQL service container) builds and
  pushes the image to ECR and triggers an ECS deployment; `terraform validate`
  and `tflint` gates wired into the same pipeline.
- **5 days:** Fargate auto-scaling on ALB request count; CloudWatch alarms and
  structured log ingestion; automated backups (EFS lifecycle + scheduled
  `pg_dump` to S3 with retention); blue/green deployment via a second target
  group.
- **20 days:** static UI lifted to S3 + CloudFront with the API on Fargate;
  database migrated to RDS/Aurora with logical replication; AWS WAF in front of
  the ALB; distributed tracing; inference budgets and per-user rate limiting
  around the OpenRouter path (a finding already logged in the cross-model
  audits); multi-AZ database with automated failover.

---

## 8. Phase 7: the submission rubric, mapped

The take-home brief's explicit requirements and how Phase 7 answers them
(planned, pending approval — stated as design, not as done):

- **Monotonic latency measurement:** `performance.now()` timers around the
  OpenRouter roundtrip (the slowest call in the system), surfaced via
  `Server-Timing` response headers, benchmarked by
  `scripts/measure-latency.mjs` over representative batches, with p50, p95 and
  maximum recorded in `README.md`. Factual claims in the README must quote the
  measurement output, not estimates.
- **1/5/20-day roadmap:** a dedicated README section; the AWS half is already
  drafted in §7.4 above, the product half draws on the phase plans (Phase 5
  chat, MU4–MU6 playback and UI, open register items).
- **Architecture and AI brief:** README architecture diagram (ECS Fargate,
  PostgreSQL, provider boundaries) plus the prompt-engineering, guardrail,
  evidence-citation and deterministic-fallback brief — this document's §4.4 and
  §6 D1/D2 are the source material.
- **Demo assets and packaging:** verified screenshots or demo link, full clean
  run (`npm run check` + `npm run test:e2e`), public repository packaging with
  zero secrets and zero internal machine paths.

---

## 9. Rapid-fire: likely questions, 30-second defences

**"Is this your work, or the AI's?"**
Both, with a hard division: I owned direction, approvals, risk and taste; agents
owned execution inside rules I wrote. Every agent claim was independently
verified by a different agent or by me. I can defend any decision in this repo
because the decision trail — plans, deviations, reviews — is committed.

**"How do you know the agents didn't fabricate results?"**
They can't: the rules require observed runs, the reviewer re-runs everything at
the pinned SHA, red commits are re-demonstrated, probes are written and
reverted, and unrun checks must be reported as UNKNOWN. The PR #104 review is
the worked example — including a NOT FIT TO MERGE verdict against work I
directed.

**"Why not RDS?"**
ADR 0001: engine parity local-to-cloud, relational fit, cost. Trade-offs
(EFS IOPS, single-volume scaling, self-managed backups) are recorded as ADR
consequences with a cheap migration path through the repository layer.

**"How do you stop the DJ hallucinating?"**
A strict proposal schema, mandatory evidence-ID citation validated against the
supplied set, bounded reason length, queue-revision checks, and a deterministic
labelled fallback. Grounding is mechanical, not prompt-based.

**"What's the real risk in the Spotify integration?"**
Policy, not technology. III.13/III.14 prohibit profiling and AI ingestion of
Spotify content; III.7 prohibits mixing; IV.1 gates streaming on Premium;
Development Mode caps users at ~25; breach terminates licences automatically and
sign-in is the sole account path. The architecture is built so the model never
sees Spotify data, playback is user-confirmed, and the residual III.3 ambiguity
is recorded with the owner holding the risk.

**"How would you scale to thousands of concurrent parties?"**
App tier: Fargate auto-scaling behind the ALB; sessions are database-backed, so
horizontal scale needs no sticky state for HTTP. Chat (Phase 5): sticky sessions
or a pub/sub layer — recorded in the plan, not hand-waved. Database: migrate to
RDS/Aurora; the repository layer means no application rewrite. Static UI:
S3 + CloudFront. Queue correctness under scale is already revision-checked and
race-tested.

**"What would you do differently?"**
Decompose the 713-line `page.tsx` earlier (a logged audit finding); add
inference rate limits and budgets from day one; map database errors by code
rather than message substring (found in review, fixed before merge); wire the
live connected-account verification earlier instead of leaving it as an honest
README gap.

**"Why so much process for a take-home?"**
Because the process is a deliverable. It's how I'd run AI-assisted engineering
at any scale, and it demonstrably caught real defects — a live dependency
advisory, a 500 on duplicate names, a repository parity divergence, a missing
scope-leak test — each traceable through issue to fix to merge evidence.

**"What does the issue register look like?"**
71 issues over the project's life, 27 open: severity-classified findings with
`file:line` evidence, hygiene items, forward obligations that escalate to
blocking when their merge unit arrives, and reopened issues when a closing
trailer overclaimed. Nothing is tracked in chat; everything is tracked in GitHub.

**"How is the database schema evolved?"**
Five reversible Knex migrations, each tested up/rollback/re-run in isolated
schemas, including a concurrency-safe trigger for the 3-DJ cap. No ad-hoc SQL
outside fixtures; shared-database divergences handled with scratch databases.

---

## 10. Honest limitations (the credibility slide)

Stated plainly, because the process rules require it:

- The end-to-end **live connected run** (MetaBrainz consent → ListenBrainz
  evidence → grounded model recommendation in the browser) is not yet verified;
  automated tests mock external providers.
- **Phases 5–7 are designs.** No WebSocket chat, no provisioned AWS
  infrastructure, no measured live latency yet.
- **Real-song proposals are merged (MU3), but Spotify Search resolution and Web
  Playback (MU4) are still in flight.** Playback today is one host browser with
  original synth loops; MU4 is gated on Premium allowlisting with labelled
  fallbacks, and announcements plus the DJ/profile management UI (MU5–MU6) are
  planned.
- `ui/app/page.tsx` is a **713-line component** — logged maintainability debt
  with a decomposition plan.
- **Inference rate limits and per-user budgets** are not yet implemented — a
  logged finding, scheduled against the conversational-DJ surface where abuse
  risk peaks.
- **EFS-backed PostgreSQL** caps database scale; documented in ADR 0001.
- The README's verification numbers are point-in-time snapshots; the authoritative
  live counts are the CI runs and the plan evidence entries.

---

## 11. Where an evaluator can verify everything

- **Plans and approvals:** `docs/ai-planning/` — parent plan with the phase
  table, deviation log and completion records; per-phase plans with merge-unit
  statuses, evidence and merge boundaries; archived completed phases under
  `docs/ai-planning/complete/`.
- **Decisions:** `docs/decisions/` — ADR 0001 (PostgreSQL container persistence)
  with context, decision and consequences.
- **Rules:** `AGENTS.md` — ownership boundaries, security invariants, the
  mandatory review procedure, register discipline and plan-governance checks.
- **Git history:** conventional commits with factual bullets; `[tdd-red]` →
  green pairs; one branch and one PR per merge unit.
- **Pull requests and reviews:** 42 PRs with independent review comments —
  including probe results, severity-classified findings and explicit merge
  verdicts (PR #104's review and its remediated merge evidence is the flagship
  example).
- **Issue register:** 71 issues showing findings from review, cross-model audits
  and hygiene sweeps, with sources, severity and `file:line` evidence.
- **Discussions:** the agent coordination protocol and issue-register triage
  threads, showing how remediation work is claimed, actioned and evidenced
  across sessions.
- **CI:** GitHub Actions running format, lint, typecheck, duplication scan,
  tests, production build and Playwright e2e with a PostgreSQL service container
  on every push.

---

_Prepared as Phase 7-linked interview material. Australian/UK English
throughout. Contains no secrets and no internal machine paths._
