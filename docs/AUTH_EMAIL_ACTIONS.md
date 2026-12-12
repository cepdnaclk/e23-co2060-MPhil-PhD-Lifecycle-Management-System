# Account email destinations

University IT sends the first invitation through the [installation commands](operations/HANDOVER.md). The CLI sends a Firebase password setup link through SMTP after committing the linked account. If delivery fails, use `npm run admin:resend -- --apply` for a recipient who has never signed in. The regular recovery form serves returning users.

1 December 2026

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

The Firebase Admin SDK still generates and validates the one-time credential action. Its continuation URL now points to the appropriate branded completion page. The URL included in application-generated emails points directly to the application's password form, with only the action mode and one-time code. The client uses the application's configured Firebase instance; a query-string API key cannot change its project.

After Firebase confirms a password action, client navigation replaces the code-bearing URL with its completion page. Completion pages are informational and grant no session, role, or account activation. Users sign in through the existing role-aware login flow.

Email verification and restoration first check the code and operation. Applying the action requires an explicit confirmation button, so merely opening an email link does not consume it. Restoring a Firebase sign-in email does not rewrite institutional records; the page tells the user when to contact the postgraduate office.

Welcome templates normalize Firebase-hosted password URLs to the app's setup page and contain a working password-recovery link. Delivery applies the same normalization to older welcome emails still waiting in the outbox, without creating a new code or sending another email. Already-delivered emails cannot be rewritten.

## Deployment configuration

The sign-in page always links to `/forgot-password`. The recovery page and API check the server configuration at request time. If email recovery is unavailable, users see office contact guidance and the API declines requests before scheduling delivery.

Recovery defaults to enabled when the database, Firebase Admin credentials, Firebase browser API key, SMTP credentials, trusted `APP_BASE_URL` and `PUBLIC_RATE_LIMIT_SECRET` (at least 32 characters) are configured. Set `ACCOUNT_PASSWORD_RECOVERY_ENABLED=false` to disable it explicitly. Existing installations with that setting must switch it to `true` after validating delivery in staging. Each local Git worktree needs its own environment configuration.

1. Set `APP_BASE_URL` to the public HTTPS origin recipients can reach. Localhost URLs are suitable only for development on that same computer. The helper rejects remote HTTP origins and URLs containing credentials.
2. Ensure the application's domain is authorized in Firebase Authentication for continuation URLs.
3. Application-generated welcome and recovery emails already link directly to the app. To use the same UI for emails generated directly by Firebase, set the custom action URL in Firebase Authentication's email templates to `https://YOUR-APPLICATION-DOMAIN/auth/action`.
4. Deploy or restart the application before generating new links. Existing links already delivered with a `firebaseapp.com` host still open Firebase's host. They can be replaced through the application's password-recovery flow. Their original continuation URLs also remain unchanged.
5. No Firebase console settings, user passwords, account roles, database records, SMTP deliveries, or queued records are changed by this implementation or its mocked tests.

The dispatcher accepts only supported modes and unambiguous one-time codes. It does not follow arbitrary continuation URLs. Only a same-origin `/account-ready` continuation selects the new-account variant of a password reset; other continuations have no effect on navigation.

## Validation

Unit and component coverage checks code verification before mutation, operation matching, missing/expired/consumed links, temporary failures, branded success navigation, local redirect allowlists, duplicate parameters, and normalization of new and queued welcome emails. Playwright coverage uses mocked Firebase endpoints and adds all new destinations to light/dark small-viewport accessibility checks. No live credential action is required.

Verified locally: 89 focused tests across 13 files, TypeScript checking, lint, and `git diff --check` pass. Browser review confirmed the account-ready layout on desktop and mobile and the unsupported-action error page.

Full production and Playwright verification remain incomplete in this environment. `npm run build` stops because the configured malware-scanner URL is HTTP while validation requires HTTPS. A separate Next compilation also encountered unavailable Google Fonts DNS and a filesystem `EPERM` creating an existing API route's build directory. No scanner configuration was changed to work around validation.

## Provider references

- [Firebase custom email action handlers](https://firebase.google.com/docs/auth/custom-email-handler)
- [Generating Firebase email action links](https://firebase.google.com/docs/auth/admin/email-action-links)
