# Documentation

- `ai-planning/` — the phased implementation plan; the source of truth for
  scope, phase status, and validation/merge boundaries.
- `decisions/` — architecture decision records (ADRs), numbered sequentially.
- `interview/` — interview playbook material linked to Phase 7: the agentic
  development process, architecture, decision defences and the AWS solution.

## Working conventions

- Planning first: no implementation until the plan is approved, with the
  approver and date recorded in the plan document.
- Branching: `main` is canonical and takes no direct commits. Implementation
  happens on `plan/<short-plan-name>/phase-<n>-<short-phase-name>` branches,
  one pull request per phase.
- Commits: conventional-commit format (`type(scope): description`) with
  factual bullet points and a ticket trailer (`NO-TICKET` while no tracker
  is in use).
- Language: Australian/UK English throughout code, docs and messages.
