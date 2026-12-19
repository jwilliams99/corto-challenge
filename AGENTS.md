# Working on Encore

Read `Encore-Handoff.md`, `README.md`, `docs/README.md` and the active plan in `docs/ai-planning/` before changing code. The handoff is private: keep machine paths and interview notes out of public-facing documentation.

## Start of work

1. Confirm `git rev-parse --show-toplevel` is this checkout and inspect `git status --short --branch --untracked-files=all`.
2. Preserve existing changes. Use the separate prototype only as read-only recovery material. Never copy its `.git`, `node_modules`, `.next`, `out`, local environment files, credentials, caches or Terraform state.
3. Check that the active plan records an approver and approval date before implementation. Record any approved scope changes there. Active phase plans live in `docs/ai-planning/`; completed phase plans are archived in `docs/ai-planning/complete/`.
4. Work on `plan/<short-plan-name>/phase-<n>-<short-phase-name>`, one PR per phase. Do not commit directly to `main` except for an explicitly approved bootstrap. Do not push or deploy without authorisation.

## Ownership and boundaries

- `ui`: browser views and playback. It consumes shared contracts and calls the API. It never holds provider or OpenRouter secrets.
- `api`: sessions, membership, room permissions, queue revisions and the authoritative API. Keep API-only provider adapters and DJ logic in this app.
- `shared`: schemas and types used by both UI and API, independent of application and provider code.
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

An agent must never review, approve, or merge its own pull requests, unless explicitly instructed to do so by the human operator for that specific pull request (blanket overrides are never permitted). In all other cases, PRs must not be merged by the agent that creates them and must be independently reviewed by a different agent who will comment on the PR.

Review every PR before merge, and review it independently: fetch the branch, read the full diff, and run `npm run check` against the PR code, plus `npm run test:e2e` when browser behaviour changed. Use a separate git worktree when the primary checkout holds uncommitted work. Report only what actually ran and was observed; never restate the PR description's claims as your own verification.

Post findings as a PR comment, since an author cannot approve its own PR. Classify every finding:

- **Critical or high** — correctness, security, consent or data-boundary defects, and plan-governance breaches such as implementing a step still marked `📝 Pending Approval`, or marking a step `✅ Complete` without traceable evidence or before its merge boundary. These block the merge: the PR must not be merged until each finding is remediated, or the owner explicitly accepts it and the acceptance is recorded as a deviation in the plan.
- **Minor** — improvements and observations that do not block the merge but must be recorded so they are not lost. File each one as a GitHub issue titled for the finding and tagged with its source (PR number and commit), unless an open issue already covers it; reference the issue number in the review comment. An observation too small to warrant its own issue must still be recorded in the review comment or PR description under an explicit "Observation" heading.

Merge only when the owner has authorised it, the suite is green against the PR code, no critical or high finding remains open, and the merge is performed by an entity other than the author agent (or upon explicit, single-PR operator override). State the merge decision explicitly either way, and coordinate merge order with any other in-flight branch touching the same files.

## Verification and handover

After the foundation phase is approved and recovered, run `npm ci`, `npm run typecheck`, `npm test` and `npm run build` from the root. Run browser checks for UI or room changes. Do not report a command as passing unless it actually ran. Update the README with verified setup and limitations. When a phase completes and its close-out merges, move its completed phase plan from `docs/ai-planning/` into `docs/ai-planning/complete/` so only active and pending phase plans remain in the root planning directory. Report the working path, changed files, checks, failures and next decision.

Use Australian/UK English. Conventional commits use `type(scope): description`, factual bullet points and a `NO-TICKET` trailer until a tracker exists.
