# Unread notifications preferences and search

**Objective** Help users find academic discussions and control interruptions with durable personal preferences.

## Starting point

Use stages 02–06, `src/components/dashboard/dashboard-messages-badge.tsx`, `src/lib/messages/`, `src/lib/notifications.ts`, `src/app/api/notifications/` and the approved [notification strategy](../audit/04-architecture-and-validation.md).

## Work

1. Synchronize the floating unread indicator and numeric conversation counts across tabs/devices. Place and navigate to an unread separator when opening a thread. Mark read only after the approved foreground visibility criterion. Keep manual unread separate from the read watermark.
2. Deliver durable private direct/group notices and membership events. Present generic notifications with authorized deep links. Honor muting, viewer preferences and active-thread suppression. Include mentions or sounds only if approved and matched with their own test coverage. Keep notice delivery separate from lifecycle email.
3. Implement personal pin/unpin, mute/unmute, archive/restore, mark read/unread and information/shared-files access. Persist independent preferences per viewer and update bounded inbox queries to reflect them.
4. Implement recipient lookup, thread search and message search inside the viewer's authorized history, with bounded sender/date/document/image/voice/link filters where approved. Fetch one bounded window on a result jump. Omit withdrawn, hidden and revoked content as policy specifies.
5. Close the presence decision with cost and privacy evidence. An approved opt-in typing or recording indicator needs a real short lifetime and audience checks. Preserve truthful availability and privacy with presence deferred.

## Acceptance checks

- Unread counters match PostgreSQL after foreground reads, manual unread, new activity, reload, cross-device updates and simultaneous reads. Backgrounding and merely opening an old region do not count as seeing new messages.
- Notice links authorize again, muting affects only the viewer, event publication is idempotent, notification surfaces expose generic preview data and lifecycle email continues independently.
- Search never returns unauthorized content, conversation or roster metadata. Search filters and jumps work with large histories and bounded queries. Pin, mute, archive and restore never alter another member's preferences.
