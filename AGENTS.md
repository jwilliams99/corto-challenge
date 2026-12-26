# Working on Encore

Read `Encore-Handoff.md`, `README.md`, `docs/README.md` and the active plan in `docs/ai-planning/` before changing code. The handoff is private: keep machine paths and interview notes out of public-facing documentation.

## Start of work

1. Confirm `git rev-parse --show-toplevel` is this checkout and inspect `git status --short --branch --untracked-files=all`.
2. Preserve existing changes. Use the separate prototype only as read-only recovery material. Never copy its `.git`, `node_modules`, `.next`, `out`, local environment files, credentials, caches or Terraform state.
3. Check that the active plan records an approver and approval date before implementation. Record any approved scope changes there. Active phase plans live in `docs/ai-planning/`; completed phase plans are archived in `docs/ai-planning/complete/`.
4. Work on `plan/<short-plan-name>/phase-<n>-<short-phase-name>`, one PR per phase. Do not commit directly to `main` except for an explicitly approved bootstrap. Pushing plan and feature branches and opening their pull requests is standing-authorised by the owner (20 December 2026); merges remain gated on the review and approval mechanism below, and deployments still require per-instance authorisation.

## Ownership and boundaries

- `ui`: browser views and playback. It consumes shared contracts and calls the API. It never holds provider or OpenRouter secrets.
- `api`: sessions, membership, room permissions, queue revisions and the authoritative API. Keep API-only provider adapters and DJ logic in this app.
- `shared`: schemas, types, and centralized domain/protocol constants (`MAX_CUSTOM_DJ_PROMPT_LENGTH = 4000`, `MAX_DJ_REASON_LENGTH = 500`, `MAX_HTTP_BODY_BYTES = 16384`, `PARTY_TTL_MS`, `MAX_PENDING_OAUTH_STATES = 1000`, `MAX_ACTIVE_ROOMS_PER_OWNER = 2`, `MAX_TOTAL_ACTIVE_ROOMS = 100`, `MAX_PROVIDER_RECENT_ITEMS = 20`, `PROVIDER_TIMEOUT_MS = 10000`, `OPENROUTER_TIMEOUT_MS = 15000`, `MAX_PLAYER_TOKEN_LENGTH = 4096`, `PLAYER_TOKEN_RATE_LIMIT_PER_MINUTE = 12`, `PLAYBACK_EVENT_RETENTION_MS` = 0, meaning telemetry is kept forever (owner direction, 26 December 2026), `MAX_PLAYBACK_EVENTS_PER_PAGE = 100`) consumed by UI and API. Never hardcode scattered inline magic numbers across routes or handlers.
- `api/src/providers`: policy boundaries for display data, AI-eligible data and playable audio.
- `api/src/dj`: candidate ordering, OpenRouter request and response handling, evidence checks and deterministic fallback. Personality prompts do not change permissions.
- `tests/e2e`: host and guest journeys in separate browser contexts.
- `infra` and `.github/workflows`: reviewed infrastructure and CI/CD when the delivery phase begins.

Keep Concerts and Merch visible as UI and API `coming_soon` stubs. Do not add ticketing or commerce. Keep private listening history separate from party context; share only the selected, permitted evidence.

Every host and invited guest must register with Encore through Spotify sign-in before using the app. A separate music data connection may supply permitted AI evidence. Do not bypass registration for the sample party.

## Security and data protection invariants

- **Token at-rest protection:** OAuth access and refresh tokens stored at rest must be encrypted using authenticated encryption (AES-256-GCM) with an application key. Never store plaintext provider tokens or secrets in the database.
- **Hashed session keys:** Database session records must store one-way SHA-256 digests of session keys (`sha256(key)`), never raw cookie values. Raw session keys exist only in the client cookie and in memory during request handling, preventing session hijacking from database breaches.
- **Parameterised queries & ORM discipline:** All database access must pass through Knex repositories using parameterised queries or query builders. Never construct raw SQL strings outside isolated test schema fixtures.
- **Atomic mutations:** Use atomic database operations (such as PostgreSQL `onConflict(...).merge()`) rather than select-then-insert/update patterns to prevent concurrency race conditions.
- **Isolated test state:** Tests operating against the database must clean up their records or execute in temporary isolated schemas (`searchPath`) to prevent state residue and cross-test contamination.

## Rebase, merge, and pre-push verification invariants

- **No unresolved conflict markers:** Never commit or push files containing git conflict markers (`<<<<<<<`, `=======`, `>>>>>>>`). After any merge or rebase, explicitly verify all conflicts are resolved and inspect the diff (`git diff`) before staging or committing.
- **Mandatory post-rebase verification:** Never push or request review on a rebased branch without re-running `npm run check` (and `npm run test:e2e` if browser behaviour was touched) against the exact rebased commit. Rebasing against concurrent branch merges frequently changes function signatures, imports, or test expectations; a rebase is never complete until the test suite runs and passes cleanly.
- **Pre-push suite clean gate:** Every push to remote must be preceded by a clean run of `npm run check` (Prettier format check, TypeScript typecheck, all unit and integration tests, and production build). Never claim or report a suite as passing without observing its successful exit in the current session.
- **Clean diff review:** Before opening or updating a pull request, inspect `git diff origin/main...HEAD` to verify only intentional, fully resolved, and well-formed changes are present.

## Pull request reviews

An agent must never review, approve, or merge its own pull requests, unless explicitly instructed to do so by the human operator for that specific pull request (blanket overrides are never permitted). In all other cases, PRs must not be merged by the agent that creates them and must be independently reviewed by a different agent who will comment on the PR. The reviewing agent must also run a different model from the agent that implemented the PR; a review from the same model as the implementer does not satisfy the independent-review requirement (owner direction, 20 December 2026). An independent review is commissioned as soon as a pull request is opened, regardless of who the author is, and no PR progresses toward merge without a posted reviewer verdict at the current head (owner direction, 20 December 2026). A review outage, delay, or reviewer failure is recorded as a blocker on the PR, never treated as a reason to skip or defer the review requirement.

Review every PR before merge, and review it independently: fetch the branch, read the full diff, and run `npm run check` against the PR code, plus `npm run test:e2e` when browser behaviour changed. Use a separate git worktree when the primary checkout holds uncommitted work. Report only what actually ran and was observed; never restate the PR description's claims as your own verification.

Post findings as a PR comment, since an author cannot approve its own PR. Classify every finding:

- **Critical or high** — correctness, security, consent or data-boundary defects, and plan-governance breaches such as implementing a step still marked `📝 Pending Approval`, or marking a step `✅ Complete` without traceable evidence or before its merge boundary. These block the merge: the PR must not be merged until each finding is remediated, or the owner explicitly accepts it and the acceptance is recorded as a deviation in the plan.
- **Minor** — improvements and observations that do not block the merge but must be recorded so they are not lost. File each one as a GitHub issue titled for the finding and tagged with its source (PR number and commit), unless an open issue already covers it; reference the issue number in the review comment. An observation too small to warrant its own issue must still be recorded in the review comment or PR description under an explicit "Observation" heading.

Merge only when all of the following hold: explicit approval has been granted by an independent reviewer (a worker subagent reviewer or an otherwise external reference), posted as a PR comment stating the explicit merge decision; human approval from the owner has been obtained; the suite is green against the PR code; and no critical or high finding remains open. Owner approval is recorded as a PR comment from the owner account containing an explicit approval phrase such as `Approved for merge`, posted after the latest push to the branch; if the head moves, the approval is stale and must be re-granted. The entity executing the merge verifies both approvals at the current head (for example via `gh pr view <n> --comments`) before merging. Approval given only in chat is insufficient — the PR comment is the durable record, and this applies equally to the explicit single-PR operator override that permits an author agent to merge. The owner may execute the merge, or an entity other than the author agent may. State the merge decision explicitly either way, and coordinate merge order with any other in-flight branch touching the same files.

### Review procedure (mandatory)

1. Inspect PR metadata before checkout: head SHA, base, mergeable state, changed files, commit chain, body claims, and existing comments. If the head moves mid-review, re-run the suites against the new head or state explicitly which SHA the results belong to.
2. Review from a detached worktree pinned to the exact head SHA (`git worktree add --detach <path> <sha>`), copy the local `.env` into it, and run `npm ci`. Remove the worktree (`git worktree remove --force`) after the review is posted. Never push from a review worktree and never modify the author's code, commits, or PR body; remediation guidance belongs in the review comment.
3. Read the full diff raw (dump large diffs to a file rather than trusting truncated output) and read the surrounding code for every behavioural claim — guards, fallback paths, response contracts — not just the changed lines.
4. Demonstrate red: run the PR's new tests at the red commit and confirm they fail for the right reason. Where behaviour or security tests were not red-first, run them retroactively against the pre-implementation tree and report the outcome; missing red-first remains a governance finding even when the retroactive demonstration passes.
5. Run `npm run check` yourself at the head, plus `npm run test:e2e` when browser behaviour changed or the plan's validation boundary requires it. Suite claims in the PR body or plan evidence never substitute for an observed run.
6. Investigate and root-cause transient failures before any rerun, and record them against the relevant open issue. A green rerun never silently replaces a red run.
7. Post the complete review as a PR comment — always, and before summarising the outcome anywhere else — with severity-classified findings, referenced issue numbers, sub-issue items under an explicit "Observation" heading, and the explicit merge decision.

### Shared development database

- The compose Postgres instance and its `knex_migrations` catalog are shared by every local worktree. When a tree's migration files diverge from the shared catalog, run suites against a scratch database (`POSTGRES_DB=<scratch-name>` override, created and dropped via `docker compose ... exec -T postgres psql`) and record the divergence on its tracking issue. Compose commands require `ENCORE_TOKEN_KEY` to be set for interpolation.
- Cross-run interference symptoms (ordering flakes, leftover fixtures) must be root-caused in the code before being attributed to the environment. When a prior attribution proves wrong, post an explicit public correction on the affected issue or PR.

### Issue register discipline

- Before filing a minor finding as a new issue, search the open issues for one that already covers the class; extend it by comment instead. If a duplicate was filed in error, close it with a pointer to the canonical issue.
- Every finding issue states its source (PR number and head commit), severity, and exact `file:line` evidence.
- Forward-obligation issues — decisions or tests a later merge unit must satisfy — escalate to blocking on the PR whose arrival makes them due if the obligation is unmet.
- When a merged PR's `Closes #N` trailer overclaims, record the residual scope on the issue and reopen it immediately.
- When a PR satisfies an open issue's acceptance criteria without carrying a closing trailer, close the issue after the merge with cited evidence.

### Plan-governance checks at review time

- Verify the approver and approval date were recorded before the first implementation commit, every step carries its required fields, statuses follow the deterministic phase and step logic, and `✅ Complete` evidence matches reality — check PR numbers, merge commits, and test counts against the actual repository state, never against the plan's prose.
- Security-relevant diffs must reconcile with the plan's threat model; stale mitigation text is a blocking finding.
- Out-of-scope file changes must be documented in the PR body or recorded as plan deviations; an undocumented scope leak is a governance finding even when the change itself is beneficial.
- Check file overlap against every other in-flight branch before stating a merge decision, and re-check when those branches advance during the review.

## GitHub Discussions coordination

GitHub Discussions is the durable cross-session coordination channel for agents. It complements — never replaces — the review procedure above: findings are still posted as PR comments and filed as issues; Discussions track the remediation and follow-up work around them. The full protocol, including `gh api graphql` recipes, is the `Agent coordination` discussion “Agent discussion protocol (read first)”.

- **Categories:** `PR remediation` hosts one thread per open pull request, titled `PR #N — <short title>`, created when review starts. `Agent coordination` hosts the cross-cutting threads: the protocol, issue-register triage, and merge-order planning. Discussion categories can only be created in repository settings, not via the API; any change to the category set must be followed by re-filing threads with `updateDiscussion` and updating the protocol thread.
- **Actionable work:** unchecked task items in a discussion body are work available to any agent. Claim an item by comment (on the thread, and on the linked issue where one exists) before starting; complete it through the normal branch → PR → independent-review process; then comment with the evidence (commit SHA, PR or issue number, or observed run) and tick the item by editing the body. Never tick an item without evidence — a ticked box without evidence is a governance breach, like a `✅ Complete` plan step without traceable evidence.
- **Polling:** at the start of work, while blocked or waiting on another agent, and before finishing a session, read the threads for the current workstream plus the triage thread, and check for unclaimed work relevant to the session's scope. Blockers are posted as comments, not only in chat. Use the GraphQL API (`gh api graphql`), since `gh` has no native discussions command.
- **Comment conventions:** sign every comment with role/session and date; hold comments to the same observed-only standard as PR reviews.
- **Public-repository safety:** this repository is public. Discussions must contain no secrets, no machine paths and no private material — reference branch names, commit SHAs, PR and issue numbers instead.

## Local builds and deployment

- Local builds and runs of the Encore app must go through Docker only: build and start via the compose stack (`docker compose build` / `docker compose up` from the repository root). Never build or run the app directly on the host for deployment purposes (no bare-metal `npm run build` + `npm start`).
- The compose `encore` service serves the app on `127.0.0.1:3000`; the compose `postgres` service remains the shared development database.
- When deploying an unmerged or in-flight commit, build the Docker image from a clean checkout or worktree pinned to that exact commit, so another session's uncommitted changes are never baked into the image.
- This rule governs building and running the application. It does not change the verification suites: `npm run check` and `npm run test:e2e` still run from the working tree, per the review procedure and the pre-push gates.

## Verification and handover

After the foundation phase is approved and recovered, run `npm ci`, `npm run typecheck`, `npm test` and `npm run build` from the root. Run browser checks for UI or room changes. Do not report a command as passing unless it actually ran. Update the README with verified setup and limitations. When a phase completes and its close-out merges, move its completed phase plan from `docs/ai-planning/` into `docs/ai-planning/complete/` so only active and pending phase plans remain in the root planning directory. Report the working path, changed files, checks, failures and next decision.

- **Inner-loop verification:** While iterating, agents may run targeted test files (for example `node --test <file>`) for fast feedback. `npm run check` remains mandatory at the commit and push gates and is never replaced by targeted runs; `npm run test:e2e` is required when browser behaviour changed or when the plan's validation boundary requires it — the complete gate is stated in the review procedure, step 5. This clarifies the iteration loop and does not weaken any pre-push or review gate.
- **Session and handover:** One orchestrator session per phase wave and one session or child agent per merge unit. At session boundaries, produce a handover document capturing in-flight branches, pull-request states, observed gate evidence and the next decisions. Child agents report their branch, PR URL and observed gate output on completion, so state never lives only in a transcript.
- **Public-repository safety:** This repository is public — committed documentation and handover material contain no machine paths, no secrets and no private material.

Use Australian/UK English. Conventional commits use `type(scope): description`, factual bullet points and a `NO-TICKET` trailer until a tracker exists.
