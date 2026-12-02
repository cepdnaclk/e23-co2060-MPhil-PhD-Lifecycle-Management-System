# Private files and voice notes

**Objective** Share approved files and optional voice notes with reliable progress and membership-scoped access.

## Starting point

Read the approved [storage and voice policies](../audit/04-architecture-and-validation.md), `src/lib/storage.ts`, `src/lib/uploads/`, `src/lib/validation/uploads.ts`, `next.config.mjs`, stage 04–05 evidence and the scanner part of the [migration gates](../../../operations/CI_AND_MIGRATION_GATES.md). Confirm a private fixture bucket and scanner or emulator contract in isolation.

## Work

1. Use a messaging-specific staging and verification service over safe existing storage primitives. Bind owner, membership, intended conversation, count, actual bytes, format and durable scan decision. Check the approved format list, file and combined sizes. Use server-generated keys and expire or clean up pending state safely.
2. Make attachment publication atomic with the message or group-image update. Recheck grants when issuing a short-lived download capability or streaming media. Reuse the existing resource ACLs for any approved academic references. Protect thumbnails, preview and audio range requests under the same message access policy.
3. Add an accessible file picker, progress, cancel, retry, optional drag/drop and clipboard image pasting. Show filename, type, size and preview where supported. Provide an authenticated image viewer and bounded previews. Preserve usable feedback when upload or download fails.
4. For approved voice notes, allow the microphone only on the required route. Use an explicit Recording control with start, duration, stop, cancel, preview and send. Check secure context, browser codec, size/duration and microphone permissions. Stop tracks and release temporary URLs. Use a keyboard-accessible player with pause, seek, duration and progress. Evaluate a waveform after measuring cost.

## Acceptance checks

- Approved files can be uploaded, previewed, downloaded and retried across authorized accounts without public object access or exposed storage keys. Report scanner and signed-access behavior with synthetic fixtures.
- Invalid format, mismatched declared data, oversized/multiple uploads, scanner timeout, interrupted transfer, retry, cancellation and cleanup take the defined path. Removed or unrelated viewers receive no private files, thumbnails or audio. Check that previously issued capabilities meet the approved revocation limit.
- Supported voice clients record, preview and play audio. Denied permissions, unsupported codec, interruption and recording/upload failure recover cleanly. Other routes retain their microphone restrictions. Keep a documented release decision if the infrastructure gate for voice remains unmet.
