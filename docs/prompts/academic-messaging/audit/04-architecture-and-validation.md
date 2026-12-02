# Proposed messaging architecture and validation

## Application boundaries

Keep the same-origin Next.js page and Route Handlers as the entry points. The page keeps the shared dashboard and delegates interactive state to client components. Resolve every request to the active canonical PostgreSQL `User.id` through Firebase sessions. A server-side messaging policy decides discovery, membership and resource access at every relevant operation. PostgreSQL is authoritative for messages, permissions, read state and notifications. Cache private responses with `private, no-store` and keep message content out of change signals, telemetry and public caches.

## Data model for review

```mermaid
erDiagram
    USER ||--o{ MEMBERSHIP : joins
    USER ||--o{ MESSAGE : authors
    THREAD ||--|{ MEMBERSHIP : admits
    THREAD ||--o| GROUP_PROFILE : describes
    THREAD ||--o{ MESSAGE : orders
    THREAD ||--o{ CONVERSATION_PREFERENCE : configures
    USER ||--o{ CONVERSATION_PREFERENCE : sets
    THREAD ||--o{ ATTACHMENT : holds
    MESSAGE |o--o{ ATTACHMENT : contains
    GROUP_PROFILE |o--o| ATTACHMENT : displays
    MESSAGE ||--o{ REACTION : receives
    USER ||--o{ REACTION : adds
    MESSAGE |o--o{ MESSAGE : repliesTo
    MESSAGE ||--o{ MESSAGE_VISIBILITY : filters
    USER ||--o{ MESSAGE_VISIBILITY : hides
    USER ||--o{ INBOX_EVENT : receives
    THREAD ||--o{ INBOX_EVENT : invalidates

    USER {
        string id PK
    }
    THREAD {
        string id PK
        string kind
        string firstUserId FK
        string secondUserId FK
        int lastSequence
        datetime updatedAt
    }
    MEMBERSHIP {
        string id PK
        string threadId FK
        string userId FK
        string role
        int joinedSequence
        int readSequence
        datetime endedAt
    }
    GROUP_PROFILE {
        string threadId PK
        string ownerUserId FK
        string name
        string description
        string scope
        string imageAttachmentId FK
    }
    MESSAGE {
        string threadId PK
        int sequence PK
        string senderId FK
        string clientSendId
        int replyToSequence
        string kind
        text body
        int version
        datetime editedAt
        datetime withdrawnAt
    }
    ATTACHMENT {
        string id PK
        string threadId FK
        int messageSequence FK
        string objectKey
        string verifiedType
        int byteSize
        string state
    }
    REACTION {
        string threadId PK
        int messageSequence PK
        string userId PK
        string emoji
    }
    CONVERSATION_PREFERENCE {
        string threadId PK
        string userId PK
        datetime mutedUntil
        datetime archivedAt
        datetime pinnedAt
        int manualUnreadSequence
    }
    MESSAGE_VISIBILITY {
        string threadId PK
        int messageSequence PK
        string userId PK
    }
    INBOX_EVENT {
        string id PK
        string viewerId FK
        string threadId FK
        bigint revision
        string kind
        int sequence
        datetime createdAt
        datetime publishedAt
        datetime notificationReadAt
    }
```

- A direct thread has one canonical unordered pair, a unique pair constraint, and exactly two members. Groups have one current owner and an active-member uniqueness constraint. Group history is bounded by the latest membership's joining sequence. Record typed system events in the same ordered message stream.
- Reserve message sequences and group changes transactionally under the thread lock. Preserve uniqueness on `(threadId, senderId, clientSendId)`. A matching retry returns the persisted result. Use the message composite key for replies, reactions and associated content. Keep edit versions and tombstones visible through revision events, since a message cursor alone cannot detect an update at an old sequence.
- Use bounded keyset pagination for inbox, history and change events. Index active membership by user/thread, message sequence by thread, and the recipients and publish status used by the event and notice paths. Stage search data and indexes using an evaluated PostgreSQL text search strategy. Add an attachment association target for group images and staging before any attachment is published.
- Read progress advances monotonically. Manual unread is a personal marker that can move independently without rewriting another user's receipt. Require a committed visible sequence, active foreground tab and visible history before submitting read updates. Count visible viewer-eligible incoming messages after the read watermark. View-hidden or withdrawn content follows the approved count rules.
- The diagram is a logical proposal. Separate provider publication state from viewer notification state if their lifecycle or retention differs. Use canonical user IDs and never expose object keys in client projections.

## Preserve existing messaging data

Add the new tables and indexes before enabling new APIs. Backfill direct pairs using existing IDs, canonical participant ordering, messages, retry IDs, timestamps, last sequence and each read watermark. Keep one authoritative write path during the backfill. Use a reversible write pause during cutover or a transactionally verified projection until the final inventory matches. Compare synthetic populated and empty rehearsals. Preserve old text, active/deactivated behavior, empty pairs, ordering and unread counts. Keep additive tables until the owner accepts restore evidence and the old data can be retired under the migration policy. [CI and migration gates](../../../operations/CI_AND_MIGRATION_GATES.md)

## Real-time delivery and recovery

| Option | Fit and constraints |
| --- | --- |
| Existing Firebase SDK and private Firestore revision document | Preferred feasibility check. Subscribe to one viewer-owned document with a read-only rules policy. Store only a revision hint. Confirm billing, project rules, IAM, active browser Firebase identity and session revocation separately. Firebase listeners emit current state on connect and can be unsubscribed. Server SDK rules are bypassed, so server-side publishing and IAM must be scoped. [Firestore listeners](https://firebase.google.com/docs/firestore/query-data/listen) · [Firestore security rules](https://firebase.google.com/docs/firestore/security/rules-conditions) |
| Supabase private Broadcast | Already a storage vendor. Private topics require Realtime authorization. The documented Firebase integration expects `role: authenticated`, while PGSMS uses the claim for its academic role. Use only a separately reviewed compatible credential design. [Supabase Realtime authorization](https://supabase.com/docs/guides/realtime/authorization) · [Firebase integration](https://supabase.com/docs/guides/auth/third-party/firebase-auth) |
| Same-origin hosted stream or WebSocket | Keeps app cookie authorization at the service boundary. Validate host duration, fanout and deployment restart behavior. Vercel supports WebSockets with instance-bound lifetimes and recommends externally durable state for reconnections. This option needs a measured cross-instance signal path. [Vercel WebSocket support](https://vercel.com/changelog/websocket-support-is-now-generally-available) · [Vercel connection limits](https://vercel.com/kb/guide/do-vercel-serverless-functions-support-websocket-connections) |
| Visibility-aware conditional refresh | Existing low-complexity fallback. Keep a bounded delta request with retry/backoff, no hidden-tab churn and accurate disconnected status. Treat this as degraded behavior when measuring the real-time release target. |

Commit durable recipient events with their underlying change. Allocate a monotonic revision per viewer and lock affected viewer counters in canonical order. Publish only the revision hint after commit and retry publication idempotently. A client receives a hint, then reauthenticates when it fetches a bounded authorized delta. Restart or account switch clears subscriptions, mutation state and buffers. On reconnect compare the last known revision and fetch missed sends, edits, reactions, membership changes and reads. Use one account-scoped subscription at most, coalescing refreshes across the floating badge, inbox and active thread. Review a cross-tab leader only if measurement justifies the complexity.

## Notifications and sensitive data

Use private per-viewer in-app messaging events with a safe generic label and a thread deep link that authorizes again. Apply viewer mute preferences at notification creation and display. Suppress duplicate interruption when the relevant thread is visible. Derive the nav dot and inbox count from read state. Keep message bodies, sender contact details, filenames, tokens and signed URLs out of push hints, analytics, logs and notification previews. Log bounded actor/action/result metadata for membership and privileged policy changes. Capture aggregate timing and failure counts. Configure transport encryption and validate session expiry, origin/CSRF, rate limits and no-store behavior.

## Private files and voice notes

Propose a dedicated private chat bucket and server-scoped staged uploads. Start with PDF, `.docx`, `.xlsx`, `.pptx`, UTF-8 text, JPEG and PNG with content validation. An initial sizing proposal is five files per message, 15 MiB each, 30 MiB combined. Use server-generated object keys. Verify actual bounded bytes, type and scanner decision before publishing. Issue a short-lived download capability or stream through the authorized route. A previously minted signed URL remains usable until its expiry, so prefer authenticated proxy access where immediate revocation is required. Record cleanup of abandoned staged uploads, verified attachments, group images and generated previews. Use a separate authorization flow for explicitly approved links to official academic files. [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)

Voice starts from an explicit user gesture, HTTPS and route-scoped permission. Probe container and codec support, handle denial/interruption, stop all media tracks on cancel/navigation and release local preview URLs. Propose a two-minute, 10 MiB recording cap and verify payload type, scan and browser playback in the same private file pathway. The current global microphone policy requires a scoped policy change for this feature. [MediaRecorder capability](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported_static) · [Media permission](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)

## Milestones and files

1. Establish the model and tests in `prisma/schema.prisma`, additive `prisma/migrations/` and `src/lib/messages/`. Introduce stable policy helpers and an isolated seed. Work through [foundation](../prompts/01-foundation-and-migration.md).
2. Extend the existing `src/app/api/messages/` and `src/components/messages/` entry points. Put shared mappings and request contracts in `src/lib/messages/`. Keep group, file and message-specific routes organized under their owning resources. Extend `src/components/dashboard/dashboard-messages-badge.tsx` only for messaging infrastructure. Work through [direct delivery](../prompts/02-direct-and-realtime.md), [interface](../prompts/03-interface-and-accessibility.md) and [groups](../prompts/04-groups-and-membership.md).
3. Add message actions, approved files and voice, and inbox/notification features. Reuse components and vendor SDKs. Plan no new packages until a measured gap demands one. Conditional infrastructure includes private object storage, a verified scanner, and an isolated real-time project configuration. Work through [actions](../prompts/05-message-actions-and-receipts.md), [files and voice](../prompts/06-private-files-and-voice.md) and [inbox and search](../prompts/07-unread-notifications-and-search.md).
4. Extend `tests/integration/` and `tests/e2e/`, document supported clients and update the operations guide. Use [hardening](../prompts/08-hardening-and-measurements.md) and [release validation](../prompts/09-validation-and-handoff.md).

## Validation and performance gates

- Extend real PostgreSQL tests for migration invariants, idempotency, deterministic ordering, group history boundaries, simultaneous access changes, receipt transitions and pending attachments. Use synthetic `TEST_DATABASE_URL` and the documented isolated browser credentials. Inventory applicable CI gates before the first implementation. [CI and migration gates](../../../operations/CI_AND_MIGRATION_GATES.md)
- Verify all five roles through actual browser and API entry points. Exercise normal and denied role pairs, admin nonmember access, logged-out and stale sessions, role changes, removed/deactivated member groups, server authorization on resource references, private storage, lost responses, concurrent tabs, and cleanup. Test application decisions, existing documents and notification/email workflows as regressions.
- Inspect supported desktop/tablet/mobile layouts at 80%, 100%, 125%, 150%, 175%, and 200% browser zoom, a 320 CSS pixel reflow equivalent, keyboard-only use, real device keyboard input, screen-reader announcements, reduced motion and both themes. Record browser, width, zoom method and exact state. Use synth-only screenshots and separate genuine browser zoom from viewport-based automated approximations. [WCAG 2.2 guidance](https://www.w3.org/WAI/WCAG22/Understanding/)
- Measure baseline before optimizing with a proposed fixture of 100 synthetic active accounts, 50 active concurrent browser sessions, 10,000 messages in a large thread and at least one 50-member group. Compare empty, steady and burst traffic. Initial goals are p95 ≤500 ms for warm inbox/history/search API calls and persisted sends, p95 ≤2 seconds from commit to another foreground viewer seeing a live update, and ≤5 seconds to reconcile a missed page after reconnection under the stated test profile. Measure selection/frame behavior, upload throughput and progress, memory and requests per idle tab, active subscription count, database query plans, latency percentiles and replication/broadcast fanout. These are proposed thresholds for review. Record instrumentation, latency profile, fixture sizes and measured results together.

## Release decisions and risks

Approval is needed for contact and roster policies, retention, read/unsend semantics and scanner/voice scope. Hosting work must prove private event transport, cost, revocation and fallback. Messaging tables must preserve existing data during migration and keep storage cleanup auditable. Review legacy direct permanent-delete behavior before changing it. Test external services in isolated configurations before recording release readiness.
