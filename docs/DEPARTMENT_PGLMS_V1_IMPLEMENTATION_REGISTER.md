# Department PGSMS Version 1 Implementation Register

> Historical implementation evidence. The recorded versions, gaps and test results describe the review date. For current setup, access and deployment use the [IT handover](operations/HANDOVER.md), [release procedure](operations/GATED_SUPABASE_RELEASE.md) and [account actions](AUTH_EMAIL_ACTIONS.md).

## Baseline

| Field | Evidence |
|---|---|
| Date | 26 July 2026 |
| Branch | `main` |
| Commit | `c1a68e70f6d753262e93d4c71e98421395a3419e` |
| WP-04 ancestor | Yes; `HEAD` is the WP-04 commit |
| Working tree before checks | Clean |
| External services | Real PostgreSQL test unavailable without opted-in `TEST_DATABASE_URL`; authenticated Firebase/Supabase/SMTP E2E not configured |

## Pre-change verification

| Command | Result |
|---|---|
| `npm ci` | Passed; 1,069 packages installed |
| `npm run audit:production` | Passed high-severity gate; 6 documented moderate findings |
| `npm run audit:all` | Passed high-severity gate; 9 documented moderate findings |
| `npm run lint` | Passed |
| `npm run typecheck` | Passed |
| `npm run prisma:validate` | Passed |
| `npm run prisma:migrate:check` | Passed; two known populated-production blockers remain |
| `npm test` | Passed: 87 files / 286 tests; 1 guarded database test skipped |
| `npm run build` | Passed; 70 route/page units |
| `npm run test:database` | Unavailable/skipped: no opted-in safe test database |
| `npm run test:e2e` | Passed: 2/2 public Chromium/accessibility tests |

## Starting inventory

- 69 API route files and 37 page files.
- Four authenticated roles; no HOD.
- Programme enum also contains MSc and MEng.
- Application admission is an Administrator status mutation that immediately
  provisions the Student.
- Registration is renewable and expires annually.
- Progress is free-text and retains retired sign-off/panel/progress-Examiner
  artifacts.
- Ethics is document-only.
- Proposal Reviewers are not explicitly assigned.
- Thesis Examiner assignments do not require HOD confirmation.
- An assigned Examiner records the shared final viva outcome.
- Corrections use a Student-selected type and Administrator Boolean approval.
- Lifecycle audit/outbox models are absent.

## Phase tracker

| Phase | State | Exit evidence |
|---|---|---|
| D0 Scope and inventory | Implemented | Approved requirements, permission matrix, workflows, route catalogue, baseline evidence |
| D1 Audit and outbox | Implemented | Append-only database trigger, atomic helper, idempotent queue keys, lease/retry/dead-letter worker, Administrator recovery UI, 13 focused tests |
| D2 Core schema/reset | Implemented | Reviewed fail-closed migration, reset/seed commands, four exact programme rules, milestone calendar tests |
| D3 HOD identity | Implemented | HOD role/profile/claim, isolated route shell and navigation, HOD creation and redirect tests |
| D4 Application/proposal | Implemented | Public proposal, named-Supervisor consent, exact reviewer assignments/reviews, HOD decision and staff work queues |
| D5 Admission/milestones | Implemented | HOD gate, idempotent execution record, four exact fixed schedules, effective-dated Supervisor assignments |
| D6 Progress/tables/CSV | Implemented | Milestone return/resubmit/approve, four fixed tables, scoped complete formula-safe CSV and export audit |
| D7 Ethics | Implemented | Student declaration, Supervisor recommendation, PG Coordinator record, HOD confirmation, immutable decision history, and confirmed gate |
| D8 Thesis examination | Implemented | Primary-Supervisor readiness, pending exact-version assignment, HOD confirmation, independent reports |
| D9 Viva/corrections/completion | Implemented locally | Independent recommendations, HOD outcome, version-bound correction review, evidence-gated HOD completion approval, atomic PG Coordinator completion, confirmed graduation, and later archive |
| D10 UI/cleanup/docs | Implemented locally | Role workspaces, completion lifecycle queue, Student released-state display, retired route/model removal, and canonical docs exist; external deployment checks remain |

## Deployment limitations

Local completion will not make the system production-ready. The WP-04 populated
data rehearsal, real scanner/storage/concurrency tests, Firebase invitation and
session tests, SMTP verification, CSP enforcement approval, hosted CI/security
settings, deployment, and recovery evidence remain external release gates.

## D1 verification

| Command | Result |
|---|---|
| `npm run lint` | Passed |
| `npm run typecheck` | Passed |
| `npm run prisma:validate` | Passed |
| `npm run prisma:migrate:check` | Passed; the two pre-existing populated-production blockers remain |
| Focused Vitest run | Passed: 3 files / 13 tests |

The existing signed maintenance job now claims an outbox batch, restores stale
leases, applies bounded exponential retry, and records every attempt. Failed or
dead-letter messages can be requeued through the Administrator-only recovery
page. The database prevents updates and deletes on lifecycle audit rows; any
correction must be expressed as a later compensating event.

## D2–D3 verification

| Command | Result |
|---|---|
| `npm run lint` | Passed |
| `npm run typecheck` | Passed |
| `npm run prisma:validate` | Passed |
| `npm run prisma:migrate:check` | Passed; Department V1 core migration recorded as a third populated-production blocker |
| Focused Vitest run | Passed: 5 files / 22 tests before the dedicated HOD profile case was added |

The core schema now separates admission execution, milestone-bound versioned
progress, ethics state, thesis readiness, exact examiner reports, independent
viva recommendations, ordered corrections, programme completion, graduation,
and archive records. The migration refuses to coerce MSc/MEng data. The
idempotent seed path always restores the four approved programme rules and can
link one account for every role when existing Firebase UIDs are supplied via
`PGLMS_SEED_USERS_JSON`; credentials are never embedded in the repository.

## D4–D10 implementation and local verification

- Added intent-specific application, progress, ethics, readiness, examination,
  viva, correction, completion, graduation, archive, and progress-table APIs.
- Removed active renewal, review-panel, routine progress-Examiner, Supervisor
  sign-off, generic status, Examiner-outcome, Boolean correction approval,
  combined archive, legacy thesis-review, and production-test routes.
- Removed legacy panel/progress-review/sign-off models in
  `20260726150000_remove_retired_department_workflows`. Its checksum-pinned
  production block requires an approved export/retention decision and rehearsal.
- Added public Supervisor selection, Administrator reviewer assignment,
  Supervisor/Examiner review work, HOD decision queues, and fixed progress
  tables for Administrator/HOD/Supervisor.
- Final ordinary suite: 88 passing files / 312 passing tests; the guarded
  real-database test also passed 1/1 against a disposable PostgreSQL database.

The final route-to-target audit also closed three gaps found after the first
D4–D10 pass:

- one-time applicant proposal-revision capability, new exact proposal version,
  exact evidence binding, and fresh Reviewer assignments;
- removal of the active free-text progress path in favor of the earliest fixed
  milestone, immutable versions, and exact verified evidence;
- Student request → primary Supervisor certification → HOD approval before the
  first thesis submission, with examiner assignment gated on HOD approval.
- Student ethics declaration → Supervisor recommendation → PG Coordinator
  record → HOD confirmation with immutable decisions and a confirmed gate.
- HOD-derived corrections tied to the originating thesis version, sealed
  Student resubmission versions, primary-Supervisor certification, required
  independent Examiner approvals, and HOD closure.
- Completion approval bound to the exact verified current thesis version and
  gated by every fixed milestone, the HOD-confirmed ethics state, the final
  viva outcome, and closed corrections. PG Coordinator completion now updates
  the Student, fixed registration, thesis, audit, and outbox atomically;
  confirmed graduation and non-destructive archive remain later commands.
- Added
  `20260726231000_finalize_completion_graduation_archive_states`, which
  replaces legacy completion enums, exact-version-binds existing completion
  rows, and is checksum-pinned against populated deployment until its fail-closed
  backfill is rehearsed.

## Remaining release limitations

No known Department V1 completion-state delta remains in the local
implementation. The final populated-data migration and backup-recovery
rehearsal completed locally on 27 July 2026. Live test-environment Firebase
authentication and Supabase-backed role-dashboard checks completed on 27 July
2026. Storage/scanner/SMTP checks, acceptance of the rehearsal, and deployment
approval remain external release gates.

| Final command | Result |
|---|---|
| `npm run audit:production` | Passed configured high gate; 6 moderate transitive findings |
| `npm run audit:all` | Passed configured high gate; 9 moderate transitive findings |
| `npm run lint` | Passed |
| `npm run typecheck` | Passed |
| `npm run prisma:validate` | Passed |
| `npm run prisma:migrate:check` | Passed; eight checksum-pinned production blockers |
| `npm test` | Passed: 88 files / 312 tests; 1 guarded database test skipped |
| `npm run build` | Passed: 89 static pages generated and active route manifest compiled |
| `npm run test:e2e` | Passed: 2/2 public Chromium/accessibility tests |
| `npm run test:database` | Passed: 1/1 against a disposable PostgreSQL database after all 14 migrations |

## Final repository-wide conformance checkpoint — 27 July 2026

The final audit found that the earlier D10 statement overstated completion:
registration expiry/lapse remained active, the seed contained only programme
rules, and several retired pages and scripts still compiled or remained in the
tree. This checkpoint corrects that record.

- `Registration` is now unique per Student and contains an informational
  `expectedCompletionDate`; renewal, lapse, expiry gates, reminders, filters,
  and maintenance are removed.
- Thesis archive state is `ARCHIVED`; retired sign-off and expiry notification
  events are migrated to the neutral historical `SYSTEM_NOTICE` category.
- `npm run db:reset:sample` and `npm run database:reset` use the same guarded
  wrapper. It refuses production mode, non-local hosts, ambiguous database
  names, absent explicit opt-in, and all storage cleanup.
- The synthetic seed contains one HOD, one PG Coordinator, four Supervisors,
  four Examiners, four application-queue stages, two active Students for each
  programme/mode combination, and additional completed and graduated/archive
  records with milestones, ethics, readiness, examination, viva, correction,
  notification, and lifecycle-audit examples. It contains no passwords or
  real student data.
- The duplicate `/student/progress` route, generic `/dashboard/[role]` page,
  retired sign-off component, unsafe ad-hoc storage/database scripts,
  placeholder links, hard-coded profile identity, and dead Settings links are
  removed. `/api/cron/maintenance` now performs only overdue milestone, staged
  upload, and outbox work.
- Migration `20260727090000_finalize_department_v1_conformance` is
  checksum-pinned and blocked for populated deployment pending a sanitized
  rehearsal and registration duplicate review.

An isolated PostgreSQL 15 verification applied all 17 migrations, produced no
schema drift, seeded 20 synthetic users and 10 Students (8 active), and passed
the guarded real-database integration test. The shared database was not
modified.

Final verification passed: lint, type checking, schema validation, the
11-entry migration policy, 61 unit files/233 tests, 29 ordinary integration
files/92 tests with the guarded database case skipped there, the separate
1/1 real-database test, the 87-unit production route build, 2/2 public browser
and accessibility tests, and both high-severity dependency audit gates. The
audits continue to report the documented 6 production and 9 all-dependency
moderate transitive findings.

## Final populated migration and recovery rehearsal — 27 July 2026

The protected pre-Department-V1 populated backup restored into disposable
local PostgreSQL 15. The checksum-guarded obsolete-ledger reconciliation passed
its dry run and changed only the reviewed ledger row. All 14 pending migrations
then deployed successfully.

The ten tracked application-table counts were preserved, no duplicate
registrations existed, legacy archive and ethics states translated as designed,
all targeted conformance checks reported zero violations, migration status was
current, and Prisma reported no schema drift. Independent restoration of
checksum-recorded pre- and post-migration archives reproduced both database
states and their aggregate counts. The shared database was not accessed or
modified.

Detailed aggregate evidence and the remaining target-specific approval gates
are recorded in
`docs/operations/DEPARTMENT_V1_POPULATED_REHEARSAL_20260727.md`. All
checksum-pinned production blockers remain enabled until that evidence and the
deployment/recovery decision receive explicit project-owner approval.

## Hosted verification checkpoint — 27 July 2026

The exact hosted-evidence commit
`3bf9a88369d7d2fa341652690c343bf270700808` passed every configured hosted
job: CI Quality, Database migrations, Browser smoke, Secret scan, CodeQL
JavaScript/TypeScript analysis, and the Pages build/deployment.

The repository settings audit confirmed enabled secret scanning, push
protection, vulnerability alerts, and Dependabot security updates. Weekly npm
and GitHub Actions Dependabot updates are configured in the repository.

`main` now strictly requires CI Quality, Database migrations, Browser smoke,
Secret scan, and CodeQL JavaScript/TypeScript analysis. Protection is enforced
for Administrators; force-pushes and branch deletion are disabled. The active
Copilot review-on-push ruleset remains an additional review control.

## Authenticated role-browser verification — 27 July 2026

The external browser suite now consumes an explicitly configured credentials
file outside the repository and fails closed when the file is absent, relative,
inside the repository, or missing. Authenticated tests disable screenshots,
video, and traces so credentials cannot enter Playwright artifacts. The login
form also remains disabled until hydration and does not expose credential field
names to native form serialization.

Eight live Chromium tests passed against the shared test environment with one
synthetic account per Department V1 role:

- HOD, PG Coordinator, Supervisor, Examiner, and Student each reached their
  expected role dashboard with a secure, HTTP-only, same-site session cookie.
- The Student reached the fixed progress-milestone surface.
- The Supervisor opened a Student detail route from the supervision list.
- The Student opened the role navigation at a 320-pixel viewport.

The public browser suite remains independent of external credentials. All
accounts and lifecycle records used by the authenticated suite are synthetic
test data and are not production identities or records.

Checkpoint verification passed lint, type checking, Prisma schema validation,
the 11-entry migration policy, 91 ordinary test files/329 tests with the
guarded database case skipped, the 87-page production build, 2/2 public browser
tests, and 8/8 authenticated browser tests.

## Authenticated accessibility verification — 27 July 2026

The shared dashboard shell now exposes one main landmark and one page-level
heading across overview and workflow routes. Nested main landmarks and duplicate
route headings were removed, a keyboard-visible skip link targets the dashboard
content, and the shell suppresses non-essential animation and transition motion
when `prefers-reduced-motion: reduce` is active. The shared light-theme muted
foreground token was strengthened beyond the WCAG AA contrast threshold.

Six additional credential-protected Chromium tests cover:

- axe WCAG 2 A/AA and WCAG 2.1 A/AA scans for every role overview and one
  representative workflow route per role;
- exactly one main landmark and one `h1` on each audited page;
- reduced-motion emulation with no active dashboard animation or transition;
- keyboard access to the skip link, main landmark, and sidebar trigger.

The six-test authenticated accessibility slice passed against synthetic
test-only accounts without changing shared database records. Storage, scanner,
SMTP, the mutation-heavy full lifecycle browser journey, deployment approval,
and runtime smoke evidence remain separate release gates.

Current checkpoint verification passed the Impeccable implementation detector,
lint, type checking, Prisma validation, the 11-entry migration policy, 91
ordinary files/329 tests with the guarded database case skipped, the 87-page
production build, 2/2 public browser tests, and the complete 14/14
credential-protected browser suite.

## Isolated mutation lifecycle verification — 1 August 2026

The production-mode lifecycle runner now fails closed unless its database URL
targets a local PostgreSQL database named exactly `pglms_e2e_test`. It resets
and seeds only that database, creates five temporary Firebase role identities,
maps them into synthetic records, uses an isolated application port, disables
SMTP and browser retries, and removes the identities and temporary credential
file during teardown. The configured Supabase database was not accessed or
modified, and Supabase Storage was not reset.

The 1/1 Chromium journey passed through one Student's complete internal
lifecycle: every fixed milestone and primary-Supervisor approval, the
Student/Supervisor/PG Coordinator/HOD ethics chain, thesis readiness,
exact-version Examiner assignment, independent thesis reports and viva
recommendations, HOD major-correction outcome, Supervisor and Examiner
correction review, HOD correction closure and completion approval, PG
Coordinator completion execution, confirmed graduation, and non-destructive
archive. The browser used all five authenticated role sessions; a deterministic
second-Examiner fixture supplied the independently required two-Examiner gate.
Verified document metadata was fixture-backed, leaving real Storage and scanner
behavior for its separate external-service gate.

The first complete run found that HOD acceptance changed an Examiner assignment
to `ACCEPTED` without moving the thesis from `SUBMITTED` to
`UNDER_EXAMINATION`, causing the next valid viva-scheduling command to fail.
The assignment decision now performs both changes atomically, and a focused
unit regression test covers that transition.

Final verification passed lint, type checking, Prisma validation, the 11-entry
migration policy, 92 ordinary files/333 tests with the guarded real-database
case skipped, the 87-page production build, 2/2 public browser tests, and the
1/1 isolated authenticated lifecycle journey. Live Supabase Storage and
malware-scanner behavior, configured SMTP delivery/rendering, migration-release
approval, deployment, and runtime smoke/recovery evidence remain release gates.

## External storage, mail, and scanner boundary — 1 August 2026

The configured Supabase Storage bucket passed a live isolated round trip. A
uniquely named temporary PDF was uploaded through a signed upload, found through
the authenticated object API, downloaded through both authenticated and signed
paths with matching SHA-256 checksums, and deleted. An independent prefix check
confirmed that no connectivity-test object remained. No application database
record or existing storage object was changed.

The configured SMTP service passed authentication, server acceptance, and
recipient inbox delivery for one approved, non-confidential test message. The
recipient confirmed delivery using the generated test reference. Firebase Admin
also passed a read-only connectivity check without creating or changing an
identity.

The provider-neutral malware-scanner boundary now requires authenticated HTTPS
in production, caps scanner JSON responses at 4 KiB, and converts connection,
timeout, non-success, malformed-response, missing-decision, and unsafe-decision
conditions into fail-closed upload verification errors. The scanner request
continues to bind the raw bytes to the encoded filename and server-computed
SHA-256 checksum. Nine focused upload-verification tests, lint, and type
checking passed after the hardening.

The final repository verification passed 92 ordinary test files and 338 tests
with the guarded real-database case skipped, plus lint, type checking, and the
87-page production build.

A deployed scanner endpoint is still required. Its privacy/retention terms,
processing region, 50 MiB request support, signature-update process,
availability, and clean/malicious behavior must be approved and tested before
production upload finalization is enabled.
