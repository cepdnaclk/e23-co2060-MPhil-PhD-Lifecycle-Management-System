# Later Implementations

**Last reviewed:** 12 December 2026

This checklist tracks remaining operational work. University IT records evidence separately for each deployment.

## Required before populated production deployment

- [ ] **Provision private malware scanning.** Deploy or approve an authenticated
  HTTPS scanner, then configure `MALWARE_SCANNER_URL` and
  `MALWARE_SCANNER_TOKEN` in Vercel Preview and Production. The scanner must
  accept raw file bytes and return `{ "clean": true }`. Do not send student or
  research documents to a public multi-engine service without an approved data
  processing decision. The temporary `ALLOW_UNSCANNED_UPLOADS=true` demo mode
  must then be removed, and all records with `malwareScanStatus=PENDING` must
  be scanned or quarantined before they are treated as safe. Without either a
  scanner or the explicit demo mode, production uploads return `503`.
- [ ] **Validate the direct-upload flow in protected staging.** Test valid PDF
  and ZIP files below and above Vercel's 4.5 MB Function payload boundary,
  invalid signatures, unsafe archives, scanner rejection and timeout, deletion,
  draft recovery, and final application submission against an isolated private
  Supabase bucket.
- [ ] **Rehearse each database change.** Use a sanitized populated copy, record
  the result and obtain the target-specific approval for any blocked migrations.
- [ ] **Monitor scheduled maintenance.** Confirm the [daily Vercel job](operations/VERCEL_MAINTENANCE_CRON.md)
  runs with its configured secret. Monitor the last success, stale uploads and
  dead-letter outbox records.
- [ ] **Verify production integrations.** Run `npm run system:doctor` after
  installation. Confirm delivery, sign-in, file scanning, cron authentication,
  monitoring and recovery with the institution's approved test accounts.
- [ ] **Make decision transitions concurrency-safe.** Replace read-then-update
  HOD admission, examiner confirmation, and progress decisions with conditional
  state updates or serializable retry transactions. Add real-database race
  tests proving that conflicting decisions cannot both succeed.

## Security and reliability hardening

- [ ] Store inactivity state server-side or cryptographically bind it to the
  authenticated session so a fabricated activity cookie cannot extend a stolen
  session.
- [ ] Exchange proposal-revision link capabilities into a narrowly scoped
  HttpOnly cookie and scrub sensitive query parameters from telemetry.
- [ ] Reconcile application proposal versions and enforce one current version
  per application with a database partial unique index.
- [ ] Add deterministic email delivery identity/provider idempotency to reduce
  duplicate sends after worker retries.
- [ ] Allow safe retry of failed or stale same-day maintenance attempts.
- [ ] Centralize unexpected API error capture with route, actor, and operation
  context.
- [ ] Collect CSP reports, remove violations, and promote the report-only policy
  to enforcement without unnecessary inline-script allowances.

## Test and maintenance improvements

- [ ] Add authenticated cross-role Playwright journeys to a protected staging
  release gate, including mobile navigation and the complete applicant flow.
- [ ] Add storage, scanner, SMTP, Sentry, backup/restore, and alert-routing
  evidence from protected staging.
- [ ] Review new dependency advisories from both CI audits at each release.
- [ ] Add critical-domain coverage thresholds, browser bundle budgets, runtime
  performance budgets, and keep operational documentation version-stamped.

## Completed or currently in progress

- [x] Proposal review completion and Examiner-role gates before HOD admission.
- [x] Durable guest applicant revision-email delivery through the outbox.
- [x] Dashboard shell, loading-state, overview, public-page, login, and
  application-page theme updates.
- [x] Direct signed application uploads, verification and cleanup.
- [x] IT installer, empty-directory first invitation, private storage provisioning and doctor checks.
- [x] Reviewed-main release workflow, protected migration command and public smoke checks.
- [ ] Configure institutional secrets, reviewers, backups and staging checks for each installation using the [release checklist](operations/GATED_SUPABASE_RELEASE.md).
