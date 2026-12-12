# Direct messaging

University IT provisions the message bucket through [storage setup](HANDOVER.md). It must be distinct from the academic and avatar buckets. Files require a verified malware scanner and a non-structural scan mode. Voice also needs `MESSAGING_VOICE_ENABLED=true`.

The [academic messaging release report](academic-messaging/release-report.md) covers current routes, groups, rollout configuration and validation.

Open **Messages** using the floating button at the lower right of any dashboard. Search by the beginning of an official display name using at least three characters. Results show up to ten active, Firebase-linked accounts with their Department roles. Students, Supervisors, Examiners, Administrators, and the Head of Department use the same directory and can start a conversation with any other listed account.

Only the two participants can open a direct conversation. Group access depends on membership and academic assignments. A deactivated participant loses access and disappears from search. The other participant can still browse and mark the history as read. New messages resume if the account is reactivated. Permanent deletion of a participant's user record removes the corresponding conversations and messages.

Messages support plain text up to 2,000 characters. **Sent** appears after the server confirms that PostgreSQL saved the message. Use **Retry send** if a send could not be confirmed. Retrying uses the same send identifier, so a lost acknowledgement cannot create a second copy. Drafts are kept in the current browser workspace until it closes or the session changes.

The Messages workspace receives committed updates through the same-origin changes endpoint. The endpoint uses a PostgreSQL listener where configured and timed reconciliation otherwise. Background tabs pause refreshes and reconcile when visible again. The dashboard unread indicator refreshes periodically elsewhere in the dashboard. Marking a visible message read advances the account's read position. Use **Jump to latest** when browsing older messages.

Apply the ordered academic messaging migrations through the documented migration gates before release. The application uses the existing Firebase session and server-side Prisma connection. External PostgreSQL API roles have no row-level security policies for the messaging tables. Verify the staging Prisma role owns the tables or has the intended RLS bypass. Search, conversation creation, and new sends are rate-limited per account through PostgreSQL. The existing lifecycle notification and email systems operate separately.

Run `npm run test:database` with a migrated `TEST_DATABASE_URL` for an isolated local PostgreSQL database. Run `npx playwright test tests/e2e/direct-messages.spec.ts` with the repository's isolated browser-account credentials file. To use a local Firebase Auth Emulator, configure `FIREBASE_AUTH_EMULATOR_HOST` on the app server and `PGLMS_MESSAGING_AUTH_EMULATOR_ORIGIN` for Playwright. Use a local app URL and synthetic Firebase users with matching active Prisma users and role claims.
