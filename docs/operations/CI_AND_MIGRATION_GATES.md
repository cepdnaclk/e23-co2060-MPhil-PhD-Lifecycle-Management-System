# PGSMS CI, Dependency, and Migration Gates

See the [feature registry](../project-integrity/FEATURE_REGISTRY.md) and [branch verification procedure](../project-integrity/DEVELOPMENT_WORKFLOW.md).

Updated 12 December 2026. University IT owns hosted releases. Follow the [installation checklist](HANDOVER.md) for a new department and the [release procedure](GATED_SUPABASE_RELEASE.md) for updates.

## 1. Supported baseline

Use Node 24.15.0 and npm 11.12.1. This checkout uses Next.js 16, React 19, Prisma 5, Firebase Admin 14 and PostgreSQL. See `package.json` and `package-lock.json` for exact dependency versions. CI runs PostgreSQL 16.4. The application compiles with webpack.

## 2. Required local checks

Run these from a clean checkout before requesting review:

```text
npm ci --no-audit --no-fund
npm run prisma:generate
npm run prisma:validate
npm run prisma:migrate:check
npm run test:operations
npm run typecheck
npm run lint
npm test
npm run audit:production
npm run audit:all
npm run build
npm run test:e2e
```

`npm test` runs the unit and mocked integration suites. Database-backed suites require an isolated `TEST_DATABASE_URL`. CI separately sets `PGLMS_INSTALL_TEST_URL` to an empty migrated loopback `pglms_ci` database to test competing first-admin attempts with simulated Firebase and mail. `npm run test:e2e` runs the public Chromium and accessibility smoke set. Tests tagged `@external` require isolated Firebase, Supabase, and authenticated test accounts and are run separately with `npm run test:e2e:external`; that command requires `PGLMS_E2E_CREDENTIALS_FILE` to point to a protected absolute path outside the repository and fails closed otherwise. Credential-bearing tests wait for client hydration and disable traces, screenshots, and video.

`npm run test:e2e:lifecycle` is the destructive authenticated release journey.
It requires `PGLMS_E2E_DATABASE_URL` to resolve to a local PostgreSQL database
named exactly `pglms_e2e_test`. The runner resets and seeds that database,
builds before importing Prisma into its parent process, creates temporary
Firebase role identities from the configured Admin project, uses an isolated
application port, disables retries and SMTP, and removes the identities and
temporary credentials in teardown. It never accepts the normal or remote
`DATABASE_URL` and never clears Supabase Storage. Live storage, scanner, and
SMTP validation remain separate release gates.

The CI database starts with simulated Supabase grants for `anon` and `authenticated`.
The installation test checks that the final application tables and migration ledger
are inaccessible to those roles. Review privileges in every migration that creates a
new table. Repeat this check on staging before approval.

### Malware-scanner contract

Production document finalization requires `MALWARE_SCANNER_URL` and
`MALWARE_SCANNER_TOKEN`, except during an explicitly enabled synthetic-data
demonstration with `ALLOW_UNSCANNED_UPLOADS=true`. Bypassed files retain a
`PENDING` malware scan status and require later scanning or quarantine. The
scanner endpoint must use HTTPS, accept the raw
file bytes in a `POST` request, and return a bounded JSON response containing
the boolean decision `{ "clean": true }` for an accepted file. Requests include
`X-File-Name`, `X-Content-SHA256`, and a bearer token. Timeouts, connection
errors, non-success responses, malformed or oversized JSON, missing decisions,
and every decision other than boolean `true` fail closed. The local
`FILE_SCAN_MODE=structural` escape hatch is ignored in production.

Before approving a scanner for deployment, verify the provider's handling of
confidential research documents, retention and deletion policy, processing
region, maximum request size of at least 50 MiB, availability target, signature
update process, and clean/malicious test behavior. Do not send real student
documents to public multi-engine analysis services without an approved data
processing decision.

## 3. Required hosted checks

Configure branch protection for `main` so changes cannot merge until these exact checks pass:

| Workflow | Required check | What it blocks |
|---|---|---|
| CI | `CI / Quality` | Unlocked install, invalid Prisma schema/policy, type/lint/test failure, high/critical production or development advisory, or failed production build |
| CI | `CI / Database migrations` | Migration failure, schema drift, or failed real-PostgreSQL identity-link test |
| CI | `CI / Browser smoke` | Broken public application path or serious/critical automated accessibility finding |
| CI | `CI / Secret scan` | A verified secret detected in repository history |
| CodeQL | `CodeQL / Analyze JavaScript and TypeScript` | New JavaScript/TypeScript SAST finding under the repository's configured protection rule |

Also enable GitHub secret scanning, push protection, Dependabot alerts, and Dependabot security updates in repository settings. The checked-in Dependabot configuration opens weekly npm and GitHub Actions updates. Workflow actions are pinned to immutable commit SHAs.

Repository settings are not represented by source files. Their verified
27 July 2026 state is recorded in the hosted-verification checkpoint below.

## 4. Dependency security policy

- Production and complete dependency audits reject any high or critical advisory.
- Moderate findings require a recorded dependency path, reachability assessment, owner, and review date; they are not silently treated as resolved.
- Do not use `npm audit fix --force` as an automated remediation step because it can install breaking or older direct dependencies.
- Review all `overrides` after each direct dependency upgrade and remove them when the upstream dependency graph carries a compatible patch.

### Audit evidence

Record the audit output for the exact release SHA. Historical package counts are not a security assessment of a new release. Both audit jobs run against the committed lockfile.

## 5. Test environment safety

- `.env.example` contains placeholders only; never copy real credentials into tracked files.
- A database integration run must use `TEST_DATABASE_URL`, not the development or production `DATABASE_URL`.
- The database name must contain `test` or `ci`.
- A non-local database host is rejected unless `ALLOW_REMOTE_TEST_DATABASE=true` is deliberately set for an isolated test environment.
- CI uses a disposable PostgreSQL service. External E2E suites must likewise use isolated, resettable service projects and non-production recipients.
- The lifecycle E2E runner accepts only the exact local `pglms_e2e_test` database and must not be pointed at a shared Supabase PostgreSQL instance.

## 6. Migration policy

`npm run prisma:migrate:check` scans every Prisma SQL migration for destructive statements. A new destructive migration fails unless it has an explicit reviewed entry and immutable checksum in `prisma/migration-policy.json`.

The inherited migration `20260709090000_lifecycle_examiner_reviews_and_multi_uploads` contains 21 destructive statements. Its checksum is pinned and `productionDeploymentBlocked` must remain `true`. Empty-database CI is allowed to prove that the migration sequence is syntactically executable, but this is not authorization to apply it to populated data.

Before any populated-environment deployment:

1. Inventory the affected production rows and columns.
2. Replace the destructive operation with an approved expand/backfill/verify/cutover plan, or prove that the affected data is disposable through a signed decision.
3. Rehearse on a sanitized, current-schema copy of production.
4. Record row counts, invariant checks, timing, backup identifier, restore timing, and named approval.
5. Update the policy record only after preservation and recovery evidence is accepted.

`npm run prisma:migrate:deploy` is a target-aware wrapper. It permits a truly
empty database so disposable CI provisioning remains automatic. If a populated
target has any pending migration marked `productionDeploymentBlocked`, the
command refuses to call Prisma unless `PGSMS_MIGRATION_APPROVAL_FILE` points to
a reviewed JSON artifact that:

- identifies the exact database, schema, and credential-free endpoint fingerprint;
- lists exactly every pending blocked migration and its policy checksum;
- records the approver, verified backup, and rehearsal evidence; and
- has a valid approval window of no more than seven days that has not expired.

Start from
`docs/operations/MIGRATION_DEPLOYMENT_APPROVAL.example.json`, store the completed
artifact in the protected release record, and have it reviewed with the release.
The approval file contains no database credentials and is not a replacement for
the backup, rehearsal, or change approval itself.

## 7. Deployment and recovery sequence

After verifying recovery evidence, run **Gated production release** against a successful main commit. The job checks provider targets and buckets, builds the artifact, applies approved migrations, checks schema drift and client grants, publishes the prebuilt artifact and runs public smoke tests. See [the release guide](GATED_SUPABASE_RELEASE.md) for configuration, troubleshooting and rollback.

The approval fingerprint includes the Supabase project suffix on a shared pooler. Replace any old shared-host approval. Do not modify reviewed migration SQL to resolve checksum errors.

The dated sections below are historical evidence only. Rehearse each new release separately.

## 8. Populated migration rehearsal addendum — 26 July 2026

The configured populated development database was cloned into a disposable
local PostgreSQL instance without modifying the shared database. All 24
application tables and 176 rows were copied with table-by-table count
verification. The first pending Department V1 migration initially failed
because legacy ethics-review columns had been manually reintroduced after the
July lifecycle migration.

Two paired, production-blocked migrations now preserve those legacy values
before the Department schema change and reconcile them into the staged ethics
workflow afterward:

- `20260726135000_preserve_legacy_ethics_state`
- `20260726232000_reconcile_legacy_ethics_state`

The populated clone then applied every pending migration with zero schema
drift, no unresolved document-migration issues, and no loss of users,
applications, students, documents, ethics records, progress reports,
proposals, theses, or vivas. The two legacy submitted ethics records became
`REQUIRED`, `PENDING`, and `SUPERVISOR_RECOMMENDATION`; the temporary
reconciliation table was removed.

The database-only migration `20260430160021_test` was recovered byte-for-byte
from Git history and archived under `docs/operations/recovered-migrations`.
Its checksum matches the populated database ledger, but it must not be restored
to the active Prisma migration directory because it duplicates the active
`20260501173000_backlog_complete_init` baseline and breaks empty-database
deployment. The guarded ledger-only repair and approval sequence are documented
in `docs/operations/MIGRATION_HISTORY_RECONCILIATION.md`.

A separate empty database successfully applied all 16 active migrations,
reported an up-to-date migration status, and produced zero schema drift. This
rehearsal is evidence for review, not authorization to migrate the shared
database; backup, ledger reconciliation approval, production-blocker review,
and a maintenance/rollback or roll-forward decision remain mandatory.

### Final conformance rehearsal — 27 July 2026

The final 17-migration repository state was rehearsed against the protected
pre-Department-V1 populated backup in disposable local PostgreSQL 15. The
guarded ledger reconciliation and all 14 pending migrations succeeded. Core
record counts were preserved, every targeted final-conformance invariant
reported zero violations, migration status was current, and schema drift was
zero.

Separate pre- and post-migration PostgreSQL 15 archives were checksum-recorded
and restored into empty local databases. The restored pre-change database
reproduced the legacy 25-table state, while the restored post-change database
reproduced the 49-table Department V1 state and again passed migration status
and drift checks. Only aggregate evidence was recorded and the shared database
was not accessed.

The full sanitized report is
`docs/operations/DEPARTMENT_V1_POPULATED_REHEARSAL_20260727.md`. Production
blockers remain in force until the project owner accepts the evidence, confirms
the target-specific inventory and recovery plan, and authorizes deployment.

### Hosted verification — 27 July 2026

Commit `3bf9a88369d7d2fa341652690c343bf270700808` completed the configured
hosted gates successfully:

- [CI run 30218078340](https://github.com/cepdnaclk/e23-co2060-MPhil-PhD-Lifecycle-Management-System/actions/runs/30218078340):
  Quality, Database migrations, Browser smoke, and Secret scan passed;
- [CodeQL run 30218078312](https://github.com/cepdnaclk/e23-co2060-MPhil-PhD-Lifecycle-Management-System/actions/runs/30218078312):
  JavaScript and TypeScript analysis passed;
- [Pages run 30218078156](https://github.com/cepdnaclk/e23-co2060-MPhil-PhD-Lifecycle-Management-System/actions/runs/30218078156):
  build and deployment passed.

The hosted-settings audit confirmed that secret scanning, push protection, and
vulnerability alerts are enabled. Dependabot security updates are enabled, and
the checked-in weekly Dependabot schedule is active repository configuration.

`main` is protected with strict, Administrator-enforced requirements for the
five checks listed in section 3. Force-pushes and branch deletion are disabled.
The active default-branch Copilot review ruleset remains an additional review
control; it is not counted as one of the required status checks.

## 9. WP-02 exit evidence

The local checkpoint on 25 July 2026 produced:

- clean locked install;
- strict ESLint and explicit TypeScript checks;
- 81 Vitest files / 263 tests passed, with one database test skipped in the ordinary no-test-database run;
- the same database test passed against disposable PostgreSQL after all four migrations;
- empty-database migration application, current status, and zero schema drift;
- 67-page Next.js production build;
- two Chromium browser smoke tests, including no serious/critical axe finding on the public application page;
- zero critical/high audit findings, with nine documented moderate findings;
- valid workflow YAML and a passing checksum-enforced migration policy check.

Still required for full verification:

- project-owner approval of the populated-database rehearsal and recovery
  evidence;
- isolated Firebase/Supabase/SMTP authenticated E2E coverage;
- deployment and runtime smoke evidence.
