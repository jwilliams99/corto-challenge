# Phase 11 · Listening room UI

Approved by Jason Williams on 22 December 2026 (Australia/Sydney). In progress. The owner approved the standalone room design for implementation.

## Room interface

The UI implementer will adapt the dark player, queue and chat layout to the real signed-in room on the continuous playback branch. Keep host and guest controls, real room data, chat lifecycle and DJ rotation. Use decorative scenery, no fabricated titles, playback position, participants or roles. Include visible chat errors (#237) and a shared typing timeout (#238).

## Validation and boundary

Demonstrate a failing browser regression before implementation. Verify desktop focus, mobile queue and chat navigation, server error handling, transport and natural completion. Require check, browser suite, independent review and owner approval. Coordinate with the playback branch, #251 and #273. No deployment or merge.
