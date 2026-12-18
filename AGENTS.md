# Working on Encore

Read `Encore-Handoff.md`, `README.md`, `docs/README.md` and the active plan in `docs/ai-planning/` before changing code. The handoff is private: keep machine paths and interview notes out of public-facing documentation.

## Start of work

1. Confirm `git rev-parse --show-toplevel` is this checkout and inspect `git status --short --branch --untracked-files=all`.
2. Preserve existing changes. Use the separate prototype only as read-only recovery material. Never copy its `.git`, `node_modules`, `.next`, `out`, local environment files, credentials, caches or Terraform state.
3. Check that the active plan records an approver and approval date before implementation. Record any approved scope changes there.
4. Work on `plan/<short-plan-name>/phase-<n>-<short-phase-name>`, one PR per phase. Do not commit directly to `main` except for an explicitly approved bootstrap. Do not push or deploy without authorisation.

## Ownership and boundaries

- `ui`: browser views and playback. It consumes shared contracts and calls the API. It never holds provider or OpenRouter secrets.
- `api`: sessions, membership, room permissions, queue revisions and the authoritative API. Keep API-only provider adapters and DJ logic in this app.
- `shared`: schemas and types used by both UI and API, independent of application and provider code.
- `api/src/providers`: policy boundaries for display data, AI-eligible data and playable audio.
- `api/src/dj`: candidate ordering, OpenRouter request and response handling, evidence checks and deterministic fallback. Personality prompts do not change permissions.
- `tests/e2e`: host and guest journeys in separate browser contexts.
- `infra` and `.github/workflows`: reviewed infrastructure and CI/CD when the delivery phase begins.

Keep Concerts and Merch visible as UI and API `coming_soon` stubs. Do not add ticketing or commerce. Keep private listening history separate from party context; share only the selected, permitted evidence. Do not send Spotify content to a model unless a fresh terms review explicitly establishes permission.

Every host and invited guest must register with Encore through Spotify sign-in before using the app. A separate music data connection may supply permitted AI evidence. Do not bypass registration for the sample party.

## Verification and handover

After the foundation phase is approved and recovered, run `npm ci`, `npm run typecheck`, `npm test` and `npm run build` from the root. Run browser checks for UI or room changes. Do not report a command as passing unless it actually ran. Update the README with verified setup and limitations. Report the working path, changed files, checks, failures and next decision.

Use Australian/UK English. Conventional commits use `type(scope): description`, factual bullet points and a `NO-TICKET` trailer until a tracker exists.
