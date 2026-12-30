# Account email destinations

University IT sends the first invitation through the [installation commands](operations/HANDOVER.md). The CLI sends a Firebase password setup link through SMTP after committing the linked account. If delivery fails, use `npm run admin:resend -- --apply` for a recipient who has never signed in. The regular recovery form serves returning users.

14 December 2026

## Routes and coverage

| Email or account action | Destination | Completion destination |
| --- | --- | --- |
| Administrator-created account, for every managed role | `/set-password?mode=resetPassword&oobCode=…` | `/account-ready` |
| Student account created by admission | `/set-password?mode=resetPassword&oobCode=…` | `/account-ready` |
| Forgot password | `/forgot-password`, then emailed `/reset-password?mode=resetPassword&oobCode=…` | `/password-reset-success` |
| Password change from My Account | Existing reauthentication and password change, followed by session cleanup at `/logout?passwordChanged=1` | `/password-reset-success` |
| Firebase-generated account-action email | `/auth/action?mode=…&oobCode=…` | Dispatches to the appropriate local form |
| Email verification | `/verify-email?mode=verifyEmail&oobCode=…` | `/email-verified` |
| Undo a sign-in email change | `/recover-email?mode=recoverEmail&oobCode=…` | `/email-restored` |
| Missing, expired, consumed, unsupported, or mismatched link | In-context error on the relevant page | Sign-in, password recovery where appropriate, or postgraduate-office guidance |

Existing public application success and revision pages, role dashboards, and the secure thesis download endpoint were also checked. Their destination routes already exist. The thesis URL intentionally serves a download and retains its existing authorization.

## Link generation and completion

The Firebase Admin SDK generates the one-time action. The application sends a direct link to its own password form with only the action mode and one-time code. This flow omits Firebase's optional continuation URL because the form handles completion. The client uses the application's configured Firebase instance. A query-string API key cannot change its project.

After Firebase confirms a password action, client navigation replaces the code-bearing URL with its completion page. Completion pages are informational and grant no session, role, or account activation. Users sign in through the existing role-aware login flow.

Email verification and restoration first check the code and operation. Applying the action requires an explicit confirmation button, so merely opening an email link does not consume it. Restoring a Firebase sign-in email does not rewrite institutional records; the page tells the user when to contact the postgraduate office.

Welcome templates convert Firebase-hosted password URLs to the app's setup page and include a recovery link. At delivery the server updates previously queued setup, reset, recovery, revision and thesis download links to the configured origin while preserving their codes. No new code is issued during delivery. All application SMTP messages, including IT invitations, have a university-branded HTML version and a plain-text alternative.

## Deployment configuration

The sign-in page always links to `/forgot-password`. The recovery page and API check the server configuration at request time. If email recovery is unavailable, users see office contact guidance and the API declines requests before scheduling delivery.

Recovery defaults to enabled when the database, Firebase Admin credentials, Firebase browser API key, SMTP credentials, trusted `APP_BASE_URL` and `PUBLIC_RATE_LIMIT_SECRET` (at least 32 characters) are configured. Set `ACCOUNT_PASSWORD_RECOVERY_ENABLED=false` to disable it explicitly. Existing installations with that setting must switch it to `true` after validating delivery in staging. Each local Git worktree needs its own environment configuration.

1. Set `APP_BASE_URL` on every sender and outbox worker to the public HTTPS origin of the deployment using the same Firebase project and database. Use a DNS hostname with no credentials, path, query or fragment. A local browser can still open the development server on localhost. Email recipients need the public site. Hosted validation rejects local addresses and the server never infers a destination from request headers.
2. Test `/set-password`, `/reset-password` and `/forgot-password` in a signed-out browser on a second network. Confirm the current deployment is reachable without a preview access prompt. For isolated tests, use a matching staging site and a test mailbox.
3. For emails sent directly by Firebase, configure the project's authorized domains and custom action URL `https://YOUR-APPLICATION-DOMAIN/auth/action` in Firebase Authentication. Firebase manages its own templates separately from application SMTP mail.
4. Restart local senders and redeploy hosted senders after a configuration change. Previously delivered messages cannot be changed. Ask recipients to select **Forgot password** on the public sign-in page and use the newest email. Never forward a one-time link or paste it in a support ticket.

The dispatcher accepts only supported modes and unambiguous one-time codes. It does not follow arbitrary continuation URLs. Only a same-origin `/account-ready` continuation selects the new-account variant of a password reset; other continuations have no effect on navigation.

## Validation

Unit and component coverage checks code verification before mutation, operation matching, missing/expired/consumed links, temporary failures, branded success navigation, local redirect allowlists, duplicate parameters, and normalization of new and queued welcome emails. Playwright coverage uses mocked Firebase endpoints and adds all new destinations to light/dark small-viewport accessibility checks. No live credential action is required.

Run `npm test -- tests/unit/email.test.ts tests/unit/firebase-auth.test.ts tests/unit/password-recovery.test.ts tests/unit/email-action-links.test.ts tests/unit/environment-validation.test.mjs tests/integration/email-workflow.test.ts` for mocked link and template checks. In approved staging, verify delivery and completion on a second device with a synthetic account. Include a text-only mail client and a client with images disabled.

## Provider references

- [Firebase custom email action handlers](https://firebase.google.com/docs/auth/custom-email-handler)
- [Generating Firebase email action links](https://firebase.google.com/docs/auth/admin/email-action-links)
