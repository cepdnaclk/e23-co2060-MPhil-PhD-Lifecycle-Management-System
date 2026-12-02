# Direct conversations and real-time delivery

**Objective** Make direct communication reliable across browsers and reconnects while preserving current direct privileges.

## Starting point

Read the approved role matrix, [architecture](../audit/04-architecture-and-validation.md) and stage 01 evidence. Inspect `src/app/api/messages/`, `src/lib/messages/service.ts`, `src/lib/messages/client.ts` and the installed Next.js route and deployment guides.

## Work

1. Serve bounded eligible recipient lookup, find-or-start, inbox, history, send, change delta and read operations through the application session. Keep stable history cursors and bounded loading. Preserve text, locale timestamps, drafts, retries and recovery.
2. Implement and verify the approved live transport in an isolated project before enabling it in shared environments. Commit durable events atomically with writes, publish opaque per-viewer revision hints, and fetch scoped deltas. Replay missed events after reconnection and apply idempotent ordering or version reconciliation.
3. Subscribe once per active identity across inbox, badge and selected thread. Detach and discard account-specific state on navigation, sign-out and account change. Bound fallback polling, backoff and suspended-tab work. Give the user accurate connection and pending states.
4. Show Sent after database persistence. Add a Read receipt only from verified view state. Add Delivered only when a recipient device acknowledges receipt and that behavior is approved. Surface retry with the same client identifier and preserve an unsent draft in the account-scoped workspace.

## Acceptance checks

- Two signed-in eligible roles send both directions and receive new data without refresh. Cross-session unread and inbox changes agree with PostgreSQL.
- Disconnection, backgrounding, slow or duplicate events, lost responses, rapid sends and reconnect catch up without gaps, duplicates, regression in ordering or drafts attributed to the wrong user.
- Unauthorized subscriber or viewer fixtures, deactivated account and stale session receive no private content. A revoked viewer cannot hydrate a protected change.
- Stage report includes live commit-to-visibility timing, number of listeners, fallback limits, visibility behavior and measured reconnect recovery.
