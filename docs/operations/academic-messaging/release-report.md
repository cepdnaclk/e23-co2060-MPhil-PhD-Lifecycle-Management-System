# Academic messaging implementation and release report

Use the [IT installation checklist](../HANDOVER.md) for private buckets and the [production workflow](../GATED_SUPABASE_RELEASE.md) to apply migrations. Historical test and performance results below refer to the recorded release.

The Messages workspace supports private direct conversations and invitation-only academic groups. Existing direct conversations and messages keep their identifiers, dates and read positions. The floating Messages shortcut opens the workspace from all five dashboards and hides while Messages is open.

## User workflows and permissions

| Role | Direct chats | Group creation | Membership |
| --- | --- | --- | --- |
| Student | Active linked peers | — | Invitation with an active supervision assignment or an active cohort record |
| Supervisor | Active linked peers | Supervision | Own supervision groups and invited staff groups |
| Examiner | Active linked peers | — | Invited cohort or staff groups |
| Administrator and HOD | Active linked peers | Cohort and staff committee | Invited staff groups and eligible supervision groups |

Role and active account checks use the session and current database records. Groups cap membership at 50. Owners appoint managers, transfer ownership and send announcements. Managers invite and remove eligible members and manage group details. Existing membership starts at the recorded join sequence. A new supervision assignment requires a fresh invitation. A person who leaves or is removed loses history, search and attachment access.

- Inbox search and recipient discovery use official display names. A conversation preview and date show current activity. Pin, mute, archive, restore and mark unread are per account. The dashboard shortcut reflects unread state and the notification sheet can open a conversation through a fresh authorization check. Established direct contacts can see recent activity in the Messages workspace through expiring presence records. Opening a thread resumes its first unread message or the last scroll position from the current workspace visit.
- Threads provide paged history, dates and read markers, reply jumps, copy, reactions, 15-minute edits and unsend, and Hide for me. Forwarding is limited to the author's own unwithdrawn direct text. Search is scoped to the open thread and can filter by sender, date, documents, images, voice notes and links.
- Uploads use a 4 MiB per-file cap, a 12 MiB message cap and a maximum of five files. Accepted formats are PDF, DOCX, XLSX, PPTX, plain UTF-8 text, JPEG and PNG. The picker supports transfer progress, cancellation, retry, drag and drop and pasted images. Photos open in an authenticated viewer with a download action in the conversation. Group managers can change the group image. Voice using WebM/Opus or Ogg/Opus is opt-in and uses the same checked file pipeline. An interrupted recording returns to the record control, and a failed upload can be retried from the composer using the recorded file.
- Existing PGSMS controls, color tokens and the dashboard shell provide the desktop and compact layouts. Dates, actions, dialogs, file controls and unread markers have text or accessible labels. The thread marks a visible sequence read in an active tab.

## Architecture

The [approved architecture](audit/04-architecture-and-validation.md) describes the logical model. The physical implementation extends `direct_conversations` and `direct_messages` with nullable direct pair keys for groups, message kinds, reply references, versions and retry fingerprints. Related tables store group details, membership and assignment bindings, preferences, reactions, private hides, file state, durable viewer revisions and storage deletions. A database trigger mirrors legacy direct read positions into membership rows. The reply foreign key clears only the optional sequence on deletion using PostgreSQL's column-specific `SET NULL` clause. Prisma warns about the required column in the composite key. The applied SQL retains that column and schema diff reports no drift.

Each committed mutation advances the recipient revisions in the same transaction. The PostgreSQL `LISTEN`/`NOTIFY` connection wakes the same-origin changes endpoint. That endpoint checks the current view of each thread and returns only authorized change metadata. Revision replay survives process restarts and disconnected clients. A gap or revoked membership triggers a reset. An unavailable listener uses timed reconciliation in visible tabs. The packages added are `pg` and its TypeScript definitions. Firebase Authentication, Prisma, Supabase Storage, Sharp, Zod and the application UI components are reused.

The storage service accepts bytes through the authenticated app route, validates the declared format and size, and requires a successful scanner result before verification. A message or group-image transaction links verified files. The download route rechecks access before and after object retrieval, serves private no-store responses, and handles audio ranges. PDFs and Office files download as attachments. Unsend hides the message body and file access and leaves a tombstone. The retention policy for permanently expiring published communications remains an institutional decision. Maintenance expires abandoned or retired uploads after one hour and retries queued object deletions.

## Local verification

- PostgreSQL 18.4 applied the full 23-migration chain to an empty database with an empty schema diff. The populated rehearsal preserved two direct pairs, including an empty pair, and two existing messages. Backfill preserved all four membership rows and the original read watermark. The direct pair digest was `8e26c9d12286832c5db6b09469509fec` and the direct message digest was `6ab3fad19d93a55211031275d0062951`. An unprivileged probe read zero message and membership rows.
- The full database regression script passed 12 tests in three suites, including 10 messaging cases. They cover all five direct roles, anonymous and nonmember denial, duplicate starts and sends, paging, deactivation, rate limits, retry after edit, live wakeup, rejoin boundaries, private notices, forwarding and file authorization. File scanner and storage tests used synthetic responses with the real route and database.
- All 452 unit tests passed. A production build compiled successfully using isolated synthetic settings. Type checking and repository lint passed. The exact-checksum migration policy check passed with 12 populated-deployment blockers, including the messaging reply foreign-key change.
- All eight Chromium journeys passed on the production build. They cover anonymous denial, each dashboard role, fixed shortcut placement, keyboard entry, invitation and revocation in a committee, two-way delivery, a dropped send response, offline recovery, account-switch isolation and unauthorized requests. The dark-theme message workspace had zero serious or critical axe violations in the tested direct conversation.
- Committee reflow passed at 320 CSS pixels and at widths equivalent to 80%, 100%, 125%, 150%, 175% and 200% zoom from a 1280 CSS pixel viewport. A direct conversation passed at 390 CSS pixels. Screenshot review led to moving Group info beneath the title on narrow screens. The widths test CSS reflow. Native browser zoom and assistive technology remain device checks.
- Updated `minimatch` to 11.0.10, `ws` to 8.23.1, `websocket-driver` to 0.8.3 and `terser` to 5.51.4. The package audit reported zero vulnerabilities after the lockfile refresh. [minimatch advisory](https://github.com/advisories/GHSA-c859-jr93-m5j4) · [ws advisory](https://github.com/advisories/GHSA-37g9-w4hg-h9qr) · [websocket-driver advisory](https://github.com/advisories/GHSA-c4gv-fww2-jp3r) · [Terser advisory](https://github.com/advisories/GHSA-6jpm-p5cq-9q44)

## Screenshots

These captures come from the initial production-build rehearsal with synthetic committee fixtures. The compact capture uses a 320 CSS pixel viewport.

- [Desktop in light mode](screenshots/committee-desktop.png)
- [Desktop in dark mode](screenshots/committee-dark.png)
- [Compact group thread](screenshots/committee-compact.png)

## Isolated private media rehearsal

The Chromium journey verified scanner rejection, photo preview and byte-for-byte download, blocked nonparticipant access, microphone restriction outside Messages, feedback after denied permission, interruption and cancellation, a failed voice upload followed by retry, and playback, pause, seek and range responses in a second account. The microphone used synthetic Chromium input. The storage and scanner providers were loopback fixtures, and the application used its normal routes and PostgreSQL. Physical devices and live providers remain staging checks.

Use a migrated loopback PostgreSQL test database, the Firebase Auth emulator, and the synthetic account credentials file described in the CI gates. Start the fixtures with `node tests/support/messaging-media-fixtures.mjs <test-cert.pem> <test-key.pem>`. The certificate needs `IP:127.0.0.1` as a subject alternative name. Keep the certificate and key outside tracked files. The fixture stores synthetic files in memory and checks the HTTPS scanner request's payload checksum before returning its scripted decision. [Media fixtures](../../../tests/support/messaging-media-fixtures.mjs)

Set these fixture values before the local `npx next build --webpack` and `npx next start` commands.

| Setting | Fixture value |
| --- | --- |
| `SUPABASE_URL` | `http://127.0.0.1:3221` |
| `SUPABASE_SERVICE_ROLE_KEY` | `local-messaging-fixture-storage` |
| `SUPABASE_MESSAGING_STORAGE_BUCKET` | `pgsms-messaging-fixture` |
| `MALWARE_SCANNER_URL` | `https://127.0.0.1:3222/scan` |
| `MALWARE_SCANNER_TOKEN` | `local-messaging-fixture-scanner` |
| `NODE_EXTRA_CA_CERTS` | Absolute path to the local `test-cert.pem` |
| `FILE_SCAN_MODE` | `required` |
| `MESSAGING_VOICE_ENABLED` | `true` |

Point `PLAYWRIGHT_BASE_URL` to the loopback app, `PGLMS_MESSAGING_AUTH_EMULATOR_ORIGIN` to the loopback Auth emulator, and `PGLMS_E2E_CREDENTIALS_FILE` to the synthetic accounts file. Set `PGLMS_E2E_MESSAGING_MEDIA=true` for the browser run. The opt-in suite uses Chromium's fixture microphone.

```sh
npx playwright test tests/e2e/direct-messages.spec.ts --project=chromium --workers=1 --grep "previews verified photos"
```

## Performance

Measurements used a warm local Next.js production build, PostgreSQL 18.4 and the Firebase Auth Emulator. The fixture included 100 additional synthetic active accounts, a 10,000-message direct thread and a 50-member committee. The benchmark called the authenticated HTTP routes and timed complete responses, including JSON decoding. The delta measurement includes the send request from start through the recipient's authorized wakeup and response.

| Operation | Samples | p50 | p95 |
| --- | ---: | ---: | ---: |
| Inbox | 18 | 46 ms | 64 ms |
| History for a 10,000-message thread | 18 | 81 ms | 116 ms |
| Message search | 18 | 73 ms | 86 ms |
| Persisted send to a 50-member group | 8 | 19 ms | 25 ms |
| Send request start to recipient delta | 18 | 31 ms | 48 ms |
| 50 simultaneous history requests | 50 | 1,375 ms | 1,471 ms |

The first large-history rehearsal exceeded a 25-second request deadline. The query now materializes a bounded authorized page before loading replies, reactions and attachments. The 50-request burst still exceeds the 500 ms target. These measurements use API requests on a single host. Multi-instance tests with 50 representative browser sessions, transfer timings, native-device scroll measurements and provider connection usage remain release checks.

## Main files

| Area | Files |
| --- | --- |
| Data and access | [Prisma schema](../../../prisma/schema.prisma), [migration directory](../../../prisma/migrations/), [membership rules](../../../src/lib/messages/access.ts) |
| Delivery and message operations | [Service](../../../src/lib/messages/service.ts), [change feed](../../../src/lib/messages/changes.ts), [PostgreSQL listener](../../../src/lib/messages/listener.ts), [actions](../../../src/lib/messages/actions.ts) |
| Workspace and notifications | [Messages page](../../../src/app/dashboard/messages/page.tsx), [workspace and controls](../../../src/components/messages/), [notification menu](../../../src/components/dashboard/dashboard-notifications-menu.tsx) |
| Protected attachments | [File service](../../../src/lib/messages/attachments.ts), [scanner verification](../../../src/lib/uploads/verification.ts), [scheduled cleanup](../../../src/app/api/cron/maintenance/route.ts) |
| Tests | [Repository integration cases](../../../tests/integration/direct-messages.test.ts), [browser journeys](../../../tests/e2e/direct-messages.spec.ts) |

## Deployment and operations

1. Confirm the existing migration gate and back up the staging database. Run the ordered Prisma migration deployment against a disposable copy of the target schema. Then deploy code after the schema is in place. The delivery-integrity migration replaces a reply foreign key and is tracked by the populated-deployment approval gate alongside the inherited migrations. The presence indicators require the additive presence migration.
2. Set `MESSAGING_LISTENER_DATABASE_URL` to a direct PostgreSQL or session-mode connection with the required SSL configuration. Check cross-instance delivery, restart recovery and hosting request duration with synthetic accounts. Local loopback can use `DATABASE_URL` for the listener.
3. Configure `SUPABASE_MESSAGING_STORAGE_BUCKET` as a dedicated private bucket and configure the HTTPS malware scanner and service credentials. Verify successful and rejected uploads, failures, authorization, service logs, private range requests and the scheduled cleanup result in staging.
4. After media acceptance testing, enable `MESSAGING_VOICE_ENABLED=true` for approved supported browsers. A full navigation into the Messages document applies its microphone policy. Check microphone permissions, interruption, duration, cancellation and screen-reader playback controls on the device matrix before enabling the feature.
5. Run the browser journey, accessibility and synthetic-load gates for the supported browsers and devices. Monitor transaction errors, rate limits, listener reconnects and queued storage deletion counts. Roll back application deployment first if necessary and retain the additive database changes and group data.

Public presence, last seen, typing, mentions, notification sounds, waveforms, public groups and conversation calling remain outside the initial release. Production provider validation, native browser zoom, assistive technology and the full concurrent-load acceptance profile require evidence before release.
