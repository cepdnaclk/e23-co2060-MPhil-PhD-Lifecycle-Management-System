# Message actions and receipts

**Objective** Give participants contextual actions backed by current authorization and verifiable message state.

## Starting point

Read the approved [edit, unsend and forwarding policies](../audit/03-scope-and-permissions.md) and stage 02–04 evidence. Inspect `src/components/messages/message-thread.tsx`, message routes and the persistent membership/event contract. Use shared menu, button and confirmation dialog components.

## Work

1. Add Reply and Copy. Render a compact same-thread excerpt with the sender, a jump to the original, and an unavailable fallback. Validate the original message against the actor's membership and history boundary on both reads and writes.
2. Add a compact reaction menu with approved emojis. Upsert one reaction per viewer and message, allow change/removal and show counts. Reveal bounded reaction members only where policy allows. Notify authorized viewers through the existing delta path.
3. Enforce author-only edits inside the approved window using expected version and a transactional revision update. Display Edited. Add confirmed personal Hide and approved Unsend with an authorized tombstone. Apply the approved retention policy to text and attached assets. Preserve stable sequence and avoid leaking withdrawn text through previews, search, replies and notifications.
4. Add forwarding only where approved. Recheck source and destination authorization and content eligibility. Transfer the approved content as a destination message with a Forwarded indicator. Require separate authorization and grants for any permitted forwarded asset.
5. Expose verified read state with accessible text. Distinguish pending, failed, sent, read, edited and withdrawn. Display device delivery only if recipient device acknowledgement is implemented and verified.

## Acceptance checks

- Reply previews, jumps, unavailable originals, copy, reaction counts and removal work in multiple clients. Keyboard and touch users can access menus and dismiss dialogs with focus restored.
- Normal user edits, concurrent versions, expired author windows, unauthorized viewer changes, withdrawal and personal hiding respect permissions and synchronize on reconnect.
- Forwarding fixtures exercise destination denial and excluded source data. Receipts prove read criteria and stay monotonic after manual unread. Use only real underlying state for status indicators.
