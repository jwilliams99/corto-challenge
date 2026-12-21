# Direct Spotify requests in chat · #277

Approved by Jason Williams on 22 December 2026 (Australia/Sydney). Phase 10 is in progress under #263, stacked on #273. The chat request implementer owns this merge unit.

## Approved step · in progress

An addressed listener request for a specific title by an artist should reach the server-side Spotify resolver even when inference is unavailable. Support quoted names, including multi-word DJ names. Reuse the validated public suggestion card and existing explicit queue action. Leave conversation, permission checks, budgets, playback and queue ownership intact. Ask for clarification if a recording cannot be identified.

## Threat model and validation

Apply addressing and budgets before any provider call. Bound user search fields. Use only canonical validated Spotify results. Keep catalogue metadata and prior DJ responses out of conversational model input, including after queue acceptance. Other inference paths remain tracked by #268. Do not profile participants.

Require red-first tests covering the conversational engine and real resolver with mocked external requests, successful and unsuccessful searches, addressing, limits and follow-up leakage. Run check and browser suites on the submitted head. Record evidence on the PR and require independent review and owner approval before merge. No deployment.
