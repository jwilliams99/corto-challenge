# Continuous host playback · #276

Approved by Jason Williams on 22 December 2026 (Australia/Sydney). In progress. The owner added automatic prequeue and natural advancement to the DJ remediation scope. Autonomous conversation remains excluded.

## Phase 9 · Host transport

Owner is the playback implementer. While a host plays audio, preserve existing requests or resolve an independently curated DJ selection via Spotify for an empty queue. No catalogue or listening data goes to a model. Keep guests passive. Advance once at a verified natural end, checking the room, active transport and server revision before starting audio. Stop, pause, room exit, rejected updates and unavailable media must never trigger unintended playback. Preserve SDK and preview controls.

## Evidence and boundary

Require red completion and browser tests, green check and browser gates, independent review and owner approval before merge. Track results on the PR. Coordinate page and browser changes with #251 and #273. No deployment or merge by the implementer.

## Owner clarification · 22 December 2026

Prefer the host's latest chosen DJ style, isolated by the authenticated host and DJ. Use only explicitly authored styles and preset briefs for rotation. The existing profile mixes playback-derived genres with imported data and cannot safely identify independently permitted recent preferences. Do not use that mixed profile or derive a Spotify listening profile.
