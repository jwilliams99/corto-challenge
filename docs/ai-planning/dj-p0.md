# Conversational DJ remediation · #263

Approved by Jason Williams on 22 December 2026 (Australia/Sydney) for implementation only. In progress. Base 34b7645.

## Policy and threat model

The [Developer Policy](https://developer.spotify.com/policy) III.13–14 and [Developer Terms](https://developer.spotify.com/terms) govern [catalogue search](https://developer.spotify.com/documentation/web-api/reference/search). Supersede Phase 5 Decision B. Keep Spotify content, derived profiles, account names and prior catalogue-enriched replies outside inference even with playlist sharing enabled. Allow authored requests and independently licensed, consented evidence only. Resolve after generation. Keep SDK playback user controlled. Separate review of streaming and assistant restrictions remains necessary before release.

## Approved steps and verification

Each row is a separate PR owned by the remediation implementer. Require a failing regression before correction, a clean check and independent different-model verdict at each head. Record evidence on the linked PR. Completion requires merge by an authorised party.

| Phase     | Status      | Cause and change                                                                                                                                              | Required evidence                                                                          |
| --------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| #264 P0.4 | In progress | Server passes persistence fields to strict cards and ignores failed sends. Project tracks and retry with plain text.                                          | PostgreSQL tracks, fallback, resolved and running-order cards over WebSocket               |
| #265 P0.3 | Ready       | Ascending limit then last five loses recent turns. Filter by room, retention, sender and trigger before selecting latest 20.                                  | Both stores, 100 messages, collisions, deletion and follow-up                              |
| #266 P0.5 | Ready       | Partial single-field search and unrelated fallback text. Score recording and artist together and clarify ties.                                                | Unicode, featured credits, covers, versions and URI identity                               |
| #267 P0.6 | Ready       | SQL drops cards. Add nullable validated payload and stable lifecycle keyed by message, atomic host acceptance and broadcast.                                  | Migration rollback, old rows, concurrent acceptance, replay and purge                      |
| #268 P0.7 | Ready       | Model input includes room metadata independently of playlist switch. Enforce provenance at all model boundaries.                                              | Serialised canaries with sharing on and off, including #226–228                            |
| #269 P0.8 | Ready       | Optimistic audio and separate writes permit stale or partial transitions. Commit by revision in one transaction, separate personality and reconcile failures. | Conflict, rollback, attribution, transport and stale response tests. Coordinate with #251. |

Run the browser suite with authenticated host and invited guest exchanging chat, DJ request, shared suggestion, acceptance, reconnect, playback, contextual follow-up and competing mutations. Use PostgreSQL and mock external providers. Preserve registration, room permissions and retention. No infrastructure, deployments or merges.
